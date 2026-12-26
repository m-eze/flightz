// Fares must have a seat for everyone, on fresh and on saved searches alike.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveFlight } from "@/lib/flight-providers";

const saved = vi.hoisted(() => new Map<string, { payload: unknown; expiresAt: Date }>());
vi.mock("@/lib/prisma", () => ({ prisma: { liveSearchCache: {
  findUnique: async ({ where }: { where: { key: string } }) => saved.get(where.key) ?? null,
  upsert: async ({ create }: { create: { key: string; payload: unknown; expiresAt: Date } }) => { saved.set(create.key, { ...create, payload: JSON.parse(JSON.stringify(create.payload)) }); },
} } }));
vi.mock("@/lib/flight-providers/database", () => ({ databaseProvider: { id: "database", isConfigured: () => true, search: async () => [] }, isGoogleRow: () => false }));
vi.stubEnv("FLIGHT_PROVIDERS", "");

const { forParty, searchFlights } = await import("@/lib/flight-providers");
const { valuejetFlights } = await import("@/lib/flight-providers/airline-sites");

const fare = (number: string, total: number, count?: number) => ({
  combinations: [{ number, from: "LOS", to: "ABV", departure: { date_time: "2099-01-08T13:05:00.000Z" }, arrival: { date_time: "2099-01-08T14:20:00.000Z" }, count }], amount: { total },
});
// As ValueJet answered on 26 Dec 2026: the cheapest class of 216 is sold out.
const journeys = [fare("216", 121000, 0), fare("216", 200999, 9), fare("216", 181000, 3), fare("212", 121000, 9), fare("900", 150000, 0)];
const prices = (l: LiveFlight[]) => Object.fromEntries(l.map((f) => [f.flightNumber, [f.price, f.availableSeats]]));

describe("fares with enough seats", () => {
  it("skips sold-out fares and flights", () => {
    expect(prices(forParty(valuejetFlights(journeys), 1))).toEqual({ VK216: [181000, 3], VK212: [121000, 9] });
  });
  it("moves up a fare when the cheaper one can't seat everyone", () => {
    expect(prices(forParty(valuejetFlights(journeys), 4))).toEqual({ VK216: [200999, 9], VK212: [121000, 9] });
  });
  it("keeps a fare when the airline doesn't say how many seats are left", () => {
    expect(prices(forParty(valuejetFlights([fare("216", 121000)]), 5))).toEqual({ VK216: [121000, null] });
  });
  it("keeps the fare classes out of the answer, and other airlines' flights as they are", () => {
    const [vk] = forParty(valuejetFlights(journeys), 1);
    expect(vk).not.toHaveProperty("offers");
    const { offers: _, ...other } = valuejetFlights(journeys)[0];
    expect(forParty([{ ...other, availableSeats: null }, { ...other, availableSeats: 2 }], 3)).toHaveLength(1);
  });
});

describe("a whole search", () => {
  beforeEach(() => { saved.clear(); });
  it("gives the same fares fresh and saved, and re-prices a saved search for a bigger party", async () => {
    const ask = vi.fn(async (url: string) => { if (String(url).includes("flyvaluejet")) return Response.json({ data: { _: journeys } }); throw new Error("off"); });
    vi.stubGlobal("fetch", ask); vi.spyOn(console, "warn").mockImplementation(() => {});
    const go = (pax: number) => searchFlights({ from: "LOS", to: "ABV", depart: "2099-01-08", pax });
    const asked = () => ask.mock.calls.filter(([u]) => String(u).includes("flyvaluejet")).length;
    const fresh = await go(1), again = await go(1), four = await go(4);
    expect(asked()).toBe(1); // the last two came from the saved copy
    expect(prices(fresh.flights)).toEqual({ VK216: [181000, 3], VK212: [121000, 9] });
    expect(again.flights.map((f) => f.price)).toEqual(fresh.flights.map((f) => f.price));
    const vk = (r: typeof fresh) => r.providers.find((x) => x.provider === "airlines VK")?.count;
    expect([vk(fresh), vk(again)]).toEqual([2, 2]);
    expect(prices(four.flights)).toEqual({ VK216: [200999, 9], VK212: [121000, 9] });
    vi.unstubAllGlobals();
  });
});
