// Live search orchestrator.
// FLIGHT_PROVIDERS = comma-separated provider ids to query, e.g. "tiqwa,flyrail".
// Configured providers are queried in parallel with a per-provider timeout; results
// are merged and de-duplicated (cheapest offer wins). If no live provider returns
// anything, we fall back to our own database so search never comes back empty.
import { databaseProvider } from "./database";
import { mockProvider } from "./mock";
import type { FlightProvider, LiveFlight, ProviderOutcome, SearchParams } from "./types";

export type { LiveFlight, SearchParams, ProviderOutcome } from "./types";

// Register real suppliers here as their adapters are written (e.g. tiqwaProvider).
const REGISTRY: Record<string, FlightProvider> = {
  mock: mockProvider,
};

const TIMEOUT_MS = Number(process.env.FLIGHT_PROVIDER_TIMEOUT_MS || 8000);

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
export function dedupe(flights: LiveFlight[]): LiveFlight[] {
  const best = new Map<string, LiveFlight>();
  for (const f of flights) {
    const key = `${f.flightNumber.replace(/\s+/g, "").toUpperCase()}|${f.departureTime.slice(0, 16)}`;
    const cur = best.get(key);
    if (!cur || f.price < cur.price) best.set(key, f);
  }
  return [...best.values()].sort((a, b) => a.price - b.price);
}

export async function searchFlights(params: SearchParams) {
  const providers = enabledProviders();
  const results = await Promise.all(providers.map((p) => runProvider(p, params)));
  const outcomes = results.map((r) => r.outcome);
  let flights = dedupe(results.flatMap((r) => r.flights));
  let source = flights.length ? "live" : "database";

  if (!flights.length) {
    // Our own DB is the safety net: give it a generous timeout (cold starts on Neon).
    const db = await runProvider(databaseProvider, params, 25_000);
    outcomes.push(db.outcome);
    flights = db.flights;
  }

  return { flights, total: flights.length, source, providers: outcomes };
}
