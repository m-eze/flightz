// Flights show as each source answers: stored ones, then the airlines', then Google's.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveFlight } from "@/lib/flight-providers";

const say = vi.hoisted(() => ({ google: vi.fn(), airlines: vi.fn(), other: vi.fn(), db: vi.fn(), saved: new Map<string, unknown>() }));
vi.mock("@/lib/flight-providers/serpapi", () => ({ serpapiProvider: { id: "serpapi", isConfigured: () => true, search: say.google } }));
vi.mock("@/lib/flight-providers/airline-sites", () => ({ airlineProviders: [
  { id: "airlines", airline: "UN", isConfigured: () => true, search: say.airlines }, { id: "airlines", airline: "VK", isConfigured: () => true, search: say.other },
] }));
vi.mock("@/lib/flight-providers/database", () => ({ databaseProvider: { id: "database", isConfigured: () => true, search: say.db }, isGoogleRow: (id: string) => id.startsWith("gf_") }));
vi.mock("@/lib/flight-providers/google-budget", () => ({ takeGoogleSearch: async () => null, pauseGoogle: async () => {} }));
vi.mock("@/lib/prisma", () => ({ prisma: { liveSearchCache: { findUnique: async ({ where }: { where: { key: string } }) => say.saved.get(where.key) ?? null, upsert: async ({ create }: { create: { key: string; payload: unknown } }) => { say.saved.set(create.key, create); } } } }));
vi.stubEnv("FLIGHT_PROVIDERS", "serpapi");

const { searchFlights } = await import("@/lib/flight-providers");
const { keepIds, searchLeg } = await import("@/lib/search");

const f = (flightNumber: string, source: string, price: number | null, id = `${source}-${flightNumber}`): LiveFlight => ({
  id, flightNumber, airline: { iata: flightNumber.slice(0, 2), name: flightNumber.slice(0, 2), logo: null }, origin: { code: "LOS" }, destination: { code: "ABV" },
  departureTime: "2099-01-10T06:00:00.000Z", arrivalTime: "2099-01-10T07:00:00.000Z", duration: 60, price, currency: "NGN", availableSeats: null, aircraft: null, source, bookable: false,
});
const after = <T,>(ms: number, v: T) => () => new Promise<T>((ok) => setTimeout(ok, ms, v));
const numbers = (r: { flights: { flightNumber: string }[] }) => r.flights.map((x) => x.flightNumber).sort();

describe("searchFlights as sources answer", () => {
  beforeEach(() => { vi.useFakeTimers(); say.saved.clear(); say.other.mockReset().mockImplementation(async () => []); say.db.mockImplementation(after(20, [f("EE100", "database", 90000)])); say.airlines.mockImplementation(after(2000, [f("UN500", "airline-sites", 100000)])); say.google.mockImplementation(after(9000, [f("P4700", "serpapi", 80000), f("UN500", "serpapi", 95000)])); });
  afterEach(() => { vi.useRealTimers(); });
  const run = async () => {
    const t0 = Date.now(), early: { at: number; numbers: string[] }[] = [];
    const p = searchFlights({ from: "LOS", to: "ABV", depart: "2099-01-10", pax: 1 }, "v", (r) => early.push({ at: Date.now() - t0, numbers: numbers(r) }));
    await vi.runAllTimersAsync();
    return { early, full: await p };
  };

  it("shows stored flights at once, then the airlines', then everything", async () => {
    const { early, full } = await run();
    expect(early).toEqual([{ at: 270, numbers: ["EE100"] }, { at: 2250, numbers: ["EE100", "UN500"] }]);
    expect(numbers(full)).toEqual(["EE100", "P4700", "UN500"]);
    expect(full.flights.find((x) => x.flightNumber === "UN500")?.fares).toHaveLength(2);
  });
  it("shows Google first when the airlines are the slow ones", async () => {
    say.airlines.mockImplementation(after(12000, [f("UN500", "airline-sites", 100000)]));
    expect((await run()).early.at(-1)).toEqual({ at: 9250, numbers: ["EE100", "P4700", "UN500"] });
  });
  it("shows an airline as soon as it answers, however slow another one is", async () => {
    say.other.mockImplementation(after(1000, [f("VK300", "airline-sites", 121000)])); say.airlines.mockImplementation(after(12000, [f("UN500", "airline-sites", 100000)]));
    const { early, full } = await run();
    expect(early).toEqual([{ at: 270, numbers: ["EE100"] }, { at: 1250, numbers: ["EE100", "VK300"] }, { at: 9250, numbers: ["EE100", "P4700", "UN500", "VK300"] }]);
    expect(full.flights.find((x) => x.flightNumber === "UN500")?.fares).toHaveLength(2);
  });
  it("keeps the others' fares when one airline never answers, and asks only that one next time", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    say.other.mockImplementation(after(1000, [f("VK300", "airline-sites", 121000)])); say.airlines.mockImplementation(() => new Promise(() => {}));
    const { full } = await run();
    expect(full.flights.find((x) => x.flightNumber === "VK300")?.price).toBe(121000);
    expect(full.providers.filter((x) => !x.ok).map((x) => x.provider)).toEqual(["airlines UN"]);
    expect([...say.saved.keys()].sort()).toEqual(["airlines:LOS-ABV:2099-01-10:VK", "serpapi:LOS-ABV:2099-01-10"]);
    for (const c of say.saved.values()) Object.assign(c as object, { expiresAt: new Date(Date.now() + 1e6) });
    say.airlines.mockImplementation(after(500, [f("UN500", "airline-sites", 100000)]));
    expect((await run()).full.flights.find((x) => x.flightNumber === "UN500")?.fares).toHaveLength(2);
    expect(say.other).toHaveBeenCalledTimes(1);
  });
  it("doesn't wait for our own database", async () => {
    say.db.mockImplementation(after(5000, [f("EE100", "database", 90000)]));
    expect((await run()).early).toEqual([{ at: 2250, numbers: ["UN500"] }, { at: 5250, numbers: ["EE100", "UN500"] }]);
  });
  it("sends one full answer, and no updates, when everything is quick", async () => {
    say.google.mockImplementation(after(100, [f("P4700", "serpapi", 80000)])); say.airlines.mockImplementation(after(50, [f("UN500", "airline-sites", 1)]));
    expect((await run()).early).toEqual([]);
  });
  it("sends no update for a source that found nothing", async () => {
    say.airlines.mockImplementation(after(500, []));
    expect((await run()).early).toHaveLength(1);
    say.db.mockImplementation(after(20, []));
    expect((await run()).early).toEqual([]);
  });
  it("still gives a full answer when Google fails", async () => {
    say.google.mockImplementation(() => new Promise((_, no) => setTimeout(no, 6000, new Error("down"))));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { early, full } = await run();
    expect(early).toHaveLength(2);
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
  it("keeps an id through several updates", async () => {
    const one = { ...early, flights: [f("UN504", "database", 1, "gf_1")] }, two = { ...early, flights: [f("UN504", "airline-sites", 1, "site-1"), f("VK300", "airline-sites", 1, "site-2")] };
    const three = { ...full, flights: [f("VK300", "serpapi", 1, "serpapi-2"), f("UN504", "serpapi", 1, "serpapi-1")] };
    answer([one, two, three].map((x) => JSON.stringify(x) + "\n").join(""));
    const { seen, res } = await go();
    expect(seen).toHaveLength(2);
    expect(res.flights.map((x) => x.id)).toEqual(["site-2", "gf_1"]);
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
