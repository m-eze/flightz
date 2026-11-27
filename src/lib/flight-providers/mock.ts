// Fake supplier for local testing of the merge/timeout/fallback logic.
// Enable with FLIGHT_PROVIDERS=mock. Never active in production.
// MOCK_PROVIDER_MODE: "ok" (default) | "empty" | "error" | "slow"
import type { FlightProvider, LiveFlight, SearchParams } from "./types";

export const mockProvider: FlightProvider = {
  id: "mock",
  name: "Mock supplier (dev only)",
  // VERCEL_ENV is unset locally and "production" on the live site.
  isConfigured: () => process.env.VERCEL_ENV !== "production",
  async search({ from, to, depart }: SearchParams, signal: AbortSignal): Promise<LiveFlight[]> {
    const mode = process.env.MOCK_PROVIDER_MODE || "ok";
    if (mode === "error") throw new Error("mock supplier error");
    if (mode === "slow") await new Promise((r, rej) => {
      const t = setTimeout(r, 60_000);
      signal.addEventListener("abort", () => { clearTimeout(t); rej(new Error("aborted")); });
    });
    if (mode === "empty") return [];
    const mk = (n: string, hh: string, price: number): LiveFlight => {
      const dep = new Date(`${depart}T${hh}:00:00+01:00`);
      return {
      id: `mock-${n}-${depart}-${price}`,
      flightNumber: n,
      airline: { iata: n.slice(0, 2), name: `Mock ${n.slice(0, 2)}`, logo: null },
      origin: { code: from },
      destination: { code: to },
      departureTime: dep.toISOString(),
      arrivalTime: new Date(dep.getTime() + 65 * 60_000).toISOString(),
      duration: 65,
      price,
      currency: "NGN",
      availableSeats: 9,
      aircraft: "B737",
      source: "mock",
      bookable: false,
      };
    };
    // Two copies of P4 9999 at different prices exercise de-duplication.
    return [mk("P49999", "08", 61000), mk("P49999", "08", 59000), mk("QI1234", "13", 72000)];
  },
};
