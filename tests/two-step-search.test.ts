// The first look: airlines' and stored flights while Google is still answering.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveFlight } from "@/lib/flight-providers";

const say = vi.hoisted(() => ({ google: vi.fn(), airlines: vi.fn(), db: vi.fn(), saved: new Map<string, unknown>() }));
vi.mock("@/lib/flight-providers/serpapi", () => ({ serpapiProvider: { id: "serpapi", isConfigured: () => true, search: say.google } }));
vi.mock("@/lib/flight-providers/airline-sites", () => ({ airlineSitesProvider: { id: "airlines", isConfigured: () => true, search: say.airlines } }));
vi.mock("@/lib/flight-providers/database", () => ({ databaseProvider: { id: "database", isConfigured: () => true, search: say.db }, isGoogleRow: (id: string) => id.startsWith("gf_") }));
vi.mock("@/lib/flight-providers/google-budget", () => ({ takeGoogleSearch: async () => null, pauseGoogle: async () => {} }));
vi.mock("@/lib/prisma", () => ({ prisma: { liveSearchCache: { findUnique: async ({ where }: { where: { key: string } }) => say.saved.get(where.key) ?? null, upsert: async () => {} } } }));
vi.stubEnv("FLIGHT_PROVIDERS", "serpapi");

const { searchFlights } = await import("@/lib/flight-providers");
const { keepIds, searchLeg } = await import("@/lib/search");

const f = (flightNumber: string, source: string, price: number | null, id = `${source}-${flightNumber}`): LiveFlight => ({
  id, flightNumber, airline: { iata: flightNumber.slice(0, 2), name: flightNumber.slice(0, 2), logo: null }, origin: { code: "LOS" }, destination: { code: "ABV" },
  departureTime: "2099-01-10T06:00:00.000Z", arrivalTime: "2099-01-10T07:00:00.000Z", duration: 60, price, currency: "NGN", availableSeats: null, aircraft: null, source, bookable: false,
});
const after = <T,>(ms: number, v: T) => () => new Promise<T>((ok) => setTimeout(ok, ms, v));
const numbers = (r: { flights: { flightNumber: string }[] }) => r.flights.map((x) => x.flightNumber).sort();

describe("searchFlights with a first look", () => {
  beforeEach(() => { vi.useFakeTimers(); say.saved.clear(); say.db.mockImplementation(after(20, [f("EE100", "database", 90000)])); say.airlines.mockImplementation(after(2000, [f("UN500", "airline-sites", 100000)])); say.google.mockImplementation(after(9000, [f("P4700", "serpapi", 80000), f("UN500", "serpapi", 95000)])); });
  afterEach(() => { vi.useRealTimers(); });
  const run = async () => {
    const t0 = Date.now(), early: { at: number; numbers: string[] }[] = [];
    const p = searchFlights({ from: "LOS", to: "ABV", depart: "2099-01-10", pax: 1 }, "v", (r) => early.push({ at: Date.now() - t0, numbers: numbers(r) }));
    await vi.runAllTimersAsync();
    return { early, full: await p };
  };

  it("shows the airlines once they answer, then adds Google", async () => {
    const { early, full } = await run();
    expect(early).toEqual([{ at: 2250, numbers: ["EE100", "UN500"] }]);
    expect(numbers(full)).toEqual(["EE100", "P4700", "UN500"]);
    expect(full.flights.find((x) => x.flightNumber === "UN500")?.fares).toHaveLength(2);
  });
  it("doesn't wait more than 4 seconds for a slow airline site", async () => {
    say.airlines.mockImplementation(after(8000, [f("UN500", "airline-sites", 100000)]));
    const { early, full } = await run();
    expect(early).toEqual([{ at: 4000, numbers: ["EE100"] }]);
    expect(numbers(full)).toEqual(["EE100", "P4700", "UN500"]);
  });
  it("skips the first look when Google is quick, or there's nothing to show yet", async () => {
    say.google.mockImplementation(after(1000, [f("P4700", "serpapi", 80000)]));
    expect((await run()).early).toEqual([]);
    say.google.mockImplementation(after(9000, [f("P4700", "serpapi", 80000)])); say.airlines.mockImplementation(after(500, [])); say.db.mockImplementation(after(20, []));
    expect((await run()).early).toEqual([]);
  });
  it("still gives a full answer when Google fails", async () => {
    say.google.mockImplementation(() => new Promise((_, no) => setTimeout(no, 6000, new Error("down"))));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { early, full } = await run();
    expect(early).toHaveLength(1);
    expect(numbers(full)).toEqual(["EE100", "UN500"]);
    expect(full.providers.find((x) => x.provider === "serpapi")?.ok).toBe(false);
  });
});

describe("the browser's side", () => {
  const leg = { from: "LOS", to: "ABV", date: "2099-01-10" };
  /** Sends the text in pieces of `size` bytes, so lines and the ₦ sign get split. */
  const answer = (text: string, size = 7) => vi.stubGlobal("fetch", async () => new Response(new ReadableStream({ start(c) { const b = new TextEncoder().encode(text); for (let i = 0; i < b.length; i += size) c.enqueue(b.slice(i, i + size)); c.close(); } })));
  const early = { source: "live", partial: true, providers: [], flights: [f("UN0504", "database", 1, "gf_1"), { ...f("EE100", "database", 1), aircraft: "₦" }] };
  const full = { source: "live", providers: [{ ok: true }], flights: [f("UN504", "serpapi", 1, "serpapi-1"), f("P4700", "serpapi", 1)] };
  const go = async () => { const seen: unknown[] = []; const res = await searchLeg(leg, 1, new AbortController().signal, (r) => seen.push(r)); return { seen, res }; };
  afterEach(() => { vi.unstubAllGlobals(); });

  it("reports the first look, then the full answer with ids kept", async () => {
    answer(JSON.stringify(early) + "\n" + JSON.stringify(full) + "\n");
    const { seen, res } = await go();
    expect(seen).toEqual([expect.objectContaining({ pending: true, flights: early.flights })]);
    expect(res.pending).toBeUndefined();
    expect(res.flights.map((x) => x.id)).toEqual(["gf_1", "serpapi-P4700"]);
  });
  it("keeps the first look if the connection drops, and says not everyone was reached", async () => {
    answer(JSON.stringify(early) + "\n" + JSON.stringify(full).slice(0, 40));
    expect((await go()).res).toMatchObject({ failed: false, pending: false, live: false, flights: early.flights });
  });
  it("fails when nothing usable arrives", async () => {
    answer('{"error":"Search failed"}\n');
    expect((await go()).res.failed).toBe(true);
    answer("");
    expect((await go()).res.failed).toBe(true);
  });
  it("is unsure when nothing was found and a source didn't answer", async () => {
    answer(JSON.stringify({ source: "database", flights: [], providers: [{ ok: false }] }) + "\n");
    expect((await go()).res).toMatchObject({ failed: false, unsure: true });
  });
  it("never changes the id of a flight booked on our own site", () => {
    expect(keepIds([f("EE100", "a", 1, "old")], [{ ...f("EE100", "b", 1, "real"), bookable: true }])[0].id).toBe("real");
  });
});
