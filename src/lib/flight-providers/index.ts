// Live search orchestrator.
// FLIGHT_PROVIDERS = comma-separated provider ids to query, e.g. "tiqwa,flyrail".
// Configured providers are queried in parallel with a per-provider timeout; results
// are merged and de-duplicated (cheapest offer wins). If no live provider returns
// anything, we fall back to our own database so search never comes back empty.
import { databaseProvider, isGoogleRow } from "./database";
import { mockProvider } from "./mock";
import { serpapiProvider } from "./serpapi";
import { airlineSitesProvider } from "./airline-sites";
import { pauseGoogle, takeGoogleSearch } from "./google-budget";
import { normNumber } from "@/lib/flight-number";
import { prisma } from "@/lib/prisma";
import type { Fare, FlightProvider, LiveFlight, ProviderOutcome, SearchParams } from "./types";

export type { Fare, LiveFlight, SearchParams, ProviderOutcome } from "./types";

// Register real suppliers here as their adapters are written (e.g. tiqwaProvider).
const REGISTRY: Record<string, FlightProvider> = {
  mock: mockProvider,
  serpapi: serpapiProvider,
  airlines: airlineSitesProvider,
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
      update: { payload, expiresAt, createdAt: new Date() }, // createdAt = when the fares were checked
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
  // Airline websites are free (no quota), so they always run unless "-airlines" is listed.
  const raw = process.env.FLIGHT_PROVIDERS || "";
  const ids = [...raw.split(","), ...(/-airlines/.test(raw) ? [] : ["airlines"])]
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

/** Which copy of a flight to keep: bookable here > priced live > priced DB > unpriced. */
const rank = (x: LiveFlight) =>
  x.bookable ? 5 : x.price != null ? (x.source !== "database" ? 4 : 3) : x.source === "database" ? 2 : 1;
/** Cheapest first; flights without a fare go last. */
export const byPrice = (a: { price: number | null }, b: { price: number | null }) =>
  a.price == null ? (b.price == null ? 0 : 1) : b.price == null ? -1 : a.price - b.price;

// Lagos calendar date: our timetables and Google sometimes disagree on the minute.
const lagosDate = (iso: string) => new Date(Date.parse(iso) + 3600e3).toISOString().slice(0, 10);

function faresOf(f: LiveFlight): Fare[] {
  if (f.price == null) return [];
  if (f.source === "serpapi") return [{ source: "google", price: f.price, priceUsd: f.priceUsd ?? null, checkedAt: null }];
  if (f.source === "airline-sites") return [{ source: "airline", price: f.price, checkedAt: null }];
  if (f.source === "database" && f.fareSource) return [{ source: f.fareSource, price: f.price, checkedAt: f.fareCheckedAt ?? null }];
  return [];
}

/**
 * Same flight (number + Lagos date) from several sources -> one card that keeps every
 * known fare (Google Flights, the airline's website), so people can compare.
 */
export function dedupe(flights: LiveFlight[]): LiveFlight[] {
  const groups = new Map<string, LiveFlight[]>();
  for (const f of flights) {
    const key = `${normNumber(f.flightNumber)}|${lagosDate(f.departureTime)}`;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  const out: LiveFlight[] = [];
  for (const g of groups.values()) {
    const base = { ...g.reduce((a, b) => (rank(b) > rank(a) || (rank(b) === rank(a) && byPrice(b, a) < 0) ? b : a)) };
    // One fare per source; a fresh (live) one beats a stored one.
    const bySource = new Map<string, Fare>();
    for (const f of g) for (const fare of faresOf(f)) {
      const cur = bySource.get(fare.source);
      if (!cur || (cur.checkedAt && !fare.checkedAt) || (!!cur.checkedAt === !!fare.checkedAt && fare.price < cur.price)) bySource.set(fare.source, fare);
    }
    base.fares = [...bySource.values()].sort((a, b) => a.price - b.price);
    // Bookable here: keep our selling price. Otherwise show the cheapest known fare.
    if (!base.bookable && base.fares.length) {
      base.price = base.fares[0].price;
      base.priceUsd = base.fares.find((x) => x.source === "google")?.priceUsd ?? null;
    }
    // Live sources know today's exact times better than our stored timetable.
    const live = g.find((f) => f.source !== "database");
    if (base.source === "database" && live) Object.assign(base, { departureTime: live.departureTime, arrivalTime: live.arrivalTime, duration: live.duration });
    base.availableSeats = base.availableSeats ?? g.find((f) => f.availableSeats != null)?.availableSeats ?? null;
    base.aircraft = base.aircraft ?? g.find((f) => f.aircraft)?.aircraft ?? null;
    out.push(base);
  }
  return out.sort(byPrice);
}

async function runCached(p: FlightProvider, params: SearchParams, visitor: string) {
  const key = `${p.id}:${params.from}-${params.to}:${params.depart}`;
  const hit = await cacheGet(key);
  if (hit) {
    const flights = hit.filter((f) => f.availableSeats == null || f.availableSeats >= params.pax);
    return { flights, outcome: { provider: p.id, ok: true, count: flights.length, ms: 0, cached: true } };
  }
  const paid = p.id === "serpapi";
  const refused = paid ? await takeGoogleSearch(params, visitor) : null;
  if (refused) return { flights: [], outcome: { provider: p.id, ok: false, count: 0, ms: 0, error: refused } };
  const r = await runProvider(p, params);
  if (r.outcome.ok) await cachePut(key, r.flights); // cache empty answers too: they cost a search
  else if (paid) await pauseGoogle(params);
  return r;
}

type Found = Awaited<ReturnType<typeof runProvider>>;

/** Live answers plus our stored flights -> one list. */
function combine(results: Found[], db: Found) {
  let flights = results.flatMap((r) => r.flights);
  const source = flights.length ? "live" : "database";
  // Our own DB is the safety net (generous timeout for Neon cold starts). When live
  // results exist, we still add DB flights from airlines whose DB data comes from a
  // real timetable (e.g. Enugu Air, absent from Google Flights); other airlines' DB
  // rows are synthetic and must not be mixed with real fares.
  if (!flights.length) {
    flights = dedupe(db.flights);
  } else {
    // Timetable airlines' DB rows are real flights (often bookable here); merge them in.
    // Flights stored from Google fill in when Google itself gave no answer (e.g. quota used up).
    const googleLive = flights.some((f) => f.source === "serpapi");
    const real = db.flights.filter((f) => TIMETABLE_AIRLINES.has(f.airline.iata.toUpperCase()) || (!googleLive && isGoogleRow(f.id)));
    flights = dedupe([...flights, ...real]);
  }
  return { flights, total: flights.length, source, providers: [...results, db].map((r) => r.outcome) };
}
export type SearchResult = ReturnType<typeof combine>;

const EARLY_MS = 4000; // how long the first look waits for the airlines' sites
const GRACE_MS = 250; // a saved Google answer arrives within this, so there's no need for a first look

/**
 * visitor: whose share of the Google searches this uses (an IP address, held in memory only).
 * onEarly: called at most once, with the flights found so far, if Google is still answering by then.
 */
export async function searchFlights(params: SearchParams, visitor = "unknown", onEarly?: (r: SearchResult) => void): Promise<SearchResult> {
  // The DB query runs in parallel with the live suppliers.
  const db = runProvider(databaseProvider, params, 25_000);
  const done: Found[] = []; // in the order they answer
  const asked = enabledProviders().map((p) => {
    const answer = p.id === "mock" ? runProvider(p, params) : runCached(p, params, visitor);
    return { id: p.id, answer: answer.then((r) => { done.push(r); return r; }) };
  });
  const all = Promise.all(asked.map((a) => a.answer));

  if (onEarly) {
    const others = Promise.all(asked.filter((a) => a.id !== "serpapi").map((a) => a.answer));
    const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
    const enough = Promise.race([others.then(() => wait(GRACE_MS)), wait(EARLY_MS)]);
    const stored = await Promise.race([Promise.all([enough, db]).then(([, d]) => d), Promise.all([all, db]).then(() => null)]);
    if (stored && done.length < asked.length) {
      const early = combine(done, stored);
      if (early.flights.length) onEarly(early);
    }
  }
  return combine(await all, await db);
}
