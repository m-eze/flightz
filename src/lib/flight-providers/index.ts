// Live search orchestrator.
// FLIGHT_PROVIDERS = comma-separated provider ids to query, e.g. "tiqwa,flyrail".
// Configured providers are queried in parallel with a per-provider timeout; results
// are merged and de-duplicated (cheapest offer wins). If no live provider returns
// anything, we fall back to our own database so search never comes back empty.
import { databaseProvider } from "./database";
import { mockProvider } from "./mock";
import { serpapiProvider } from "./serpapi";
import { prisma } from "@/lib/prisma";
import type { FlightProvider, LiveFlight, ProviderOutcome, SearchParams } from "./types";

export type { LiveFlight, SearchParams, ProviderOutcome } from "./types";

// Register real suppliers here as their adapters are written (e.g. tiqwaProvider).
const REGISTRY: Record<string, FlightProvider> = {
  mock: mockProvider,
  serpapi: serpapiProvider,
};

// Live answers are cached in Postgres per provider/route/day to protect paid quotas
// (SerpApi free tier = 250 searches/month). Results do not depend on pax.
const CACHE_MIN = Number(process.env.LIVE_SEARCH_CACHE_MINUTES || 360);

async function cacheGet(key: string): Promise<LiveFlight[] | null> {
  try {
    const row = await prisma.liveSearchCache.findUnique({ where: { key } });
    return row && row.expiresAt > new Date() ? (row.payload as unknown as LiveFlight[]) : null;
  } catch (e) {
    console.warn("[flight-providers] cache read failed", e instanceof Error ? e.message : e);
    return null;
  }
}

async function cachePut(key: string, flights: LiveFlight[]) {
  const expiresAt = new Date(Date.now() + CACHE_MIN * 60_000);
  const payload = flights as unknown as object;
  try {
    await prisma.liveSearchCache.upsert({
      where: { key },
      create: { key, payload, expiresAt },
      update: { payload, expiresAt },
    });
  } catch (e) {
    console.warn("[flight-providers] cache write failed", e instanceof Error ? e.message : e);
  }
}

const TIMEOUT_MS = Number(process.env.FLIGHT_PROVIDER_TIMEOUT_MS || 15000);

// Airlines whose DB flights come from the airline's real published timetable
// (scripts/enugu-air-importer.mjs), so they're shown alongside live results.
const TIMETABLE_AIRLINES = new Set(["EE", "QI"]);

export function enabledProviders(): FlightProvider[] {
  const ids = (process.env.FLIGHT_PROVIDERS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return ids
    .map((id) => REGISTRY[id])
    .filter((p): p is FlightProvider => !!p && p.isConfigured());
}

async function runProvider(
  p: FlightProvider,
  params: SearchParams,
  timeoutMs: number = TIMEOUT_MS
): Promise<{ flights: LiveFlight[]; outcome: ProviderOutcome }> {
  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const flights = await Promise.race([
      p.search(params, ctrl.signal),
      new Promise<never>((_, rej) =>
        ctrl.signal.addEventListener("abort", () => rej(new Error(`timeout after ${timeoutMs}ms`)))
      ),
    ]);
    return { flights, outcome: { provider: p.id, ok: true, count: flights.length, ms: Date.now() - started } };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.warn(`[flight-providers] ${p.id} failed: ${error}`);
    return { flights: [], outcome: { provider: p.id, ok: false, count: 0, ms: Date.now() - started, error } };
  } finally {
    clearTimeout(timer);
  }
}

/** Same flight sold by several suppliers -> keep the cheapest offer. */
const rank = (x: LiveFlight) => (x.source !== "database" ? (x.price != null ? 3 : 1) : x.price != null ? 2 : 1.5);
/** Cheapest first; flights without a fare go last. */
export const byPrice = (a: { price: number | null }, b: { price: number | null }) =>
  a.price == null ? (b.price == null ? 0 : 1) : b.price == null ? -1 : a.price - b.price;

export function dedupe(flights: LiveFlight[]): LiveFlight[] {
  const best = new Map<string, LiveFlight>();
  for (const f of flights) {
    const key = `${f.flightNumber.replace(/\s+/g, "").toUpperCase()}|${f.departureTime.slice(0, 16)}`;
    const cur = best.get(key);
    // Same flight twice: a real live fare beats our estimate, which beats a live
    // listing without a fare; between two of the same kind, the cheaper wins.
    if (!cur || rank(f) > rank(cur) || (rank(f) === rank(cur) && byPrice(f, cur) < 0)) best.set(key, f);
  }
  return [...best.values()].sort(byPrice);
}

async function runCached(p: FlightProvider, params: SearchParams) {
  const key = `${p.id}:${params.from}-${params.to}:${params.depart}`;
  const hit = await cacheGet(key);
  if (hit) {
    const flights = hit.filter((f) => f.availableSeats == null || f.availableSeats >= params.pax);
    return { flights, outcome: { provider: p.id, ok: true, count: flights.length, ms: 0, cached: true } };
  }
  const r = await runProvider(p, params);
  if (r.outcome.ok) await cachePut(key, r.flights); // cache empty answers too: they cost a search
  return r;
}

export async function searchFlights(params: SearchParams) {
  const providers = enabledProviders();
  // Start the DB query in parallel with the live suppliers.
  const dbPromise = runProvider(databaseProvider, params, 25_000);
  const results = await Promise.all(providers.map((p) => (p.id === "mock" ? runProvider(p, params) : runCached(p, params))));
  const outcomes = results.map((r) => r.outcome);
  let flights = dedupe(results.flatMap((r) => r.flights));
  const source = flights.length ? "live" : "database";

  // Our own DB is the safety net (generous timeout for Neon cold starts). When live
  // results exist, we still add DB flights from airlines whose DB data comes from a
  // real timetable (e.g. Enugu Air, absent from Google Flights); other airlines' DB
  // rows are synthetic and must not be mixed with real fares.
  const db = await dbPromise;
  outcomes.push(db.outcome);
  if (!flights.length) {
    flights = db.flights;
  } else {
    // Same flight number on the searched date = same flight, even if our timetable's
    // time is off (e.g. Ibom's Friday times); the live copy wins.
    const norm = (n: string) => n.replace(/\s+/g, "").toUpperCase();
    // A Google listing without a fare loses to our timetable copy (which has an estimate
    // and can be booked here).
    const pricedNums = new Set(flights.filter((f) => f.price != null).map((f) => norm(f.flightNumber)));
    const real = db.flights.filter((f) => TIMETABLE_AIRLINES.has(f.airline.iata.toUpperCase()) && !pricedNums.has(norm(f.flightNumber)));
    const realNums = new Set(real.map((f) => norm(f.flightNumber)));
    flights = dedupe([...flights.filter((f) => f.price != null || !realNums.has(norm(f.flightNumber))), ...real]);
  }

  return { flights, total: flights.length, source, providers: outcomes };
}
