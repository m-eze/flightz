// Route pages: addresses, and the numbers they show from stored flights.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveFlight } from "@/lib/flight-providers";

const db = vi.hoisted(() => ({ rows: [] as unknown[], seen: [] as { key: string; payload: unknown }[] }));
vi.mock("@/lib/prisma", () => ({ prisma: { airline: { findMany: async () => [{ id: "rano", name: "Rano Air", iata: "RN", logo: "/rano.jpg" }] }, flight: { findMany: async () => db.rows }, liveSearchCache: { findMany: async () => db.seen } } }));

const { AIRPORTS } = await import("@/lib/nigeria");
const { parseSlug, routePath, routeSlug, summarise } = await import("@/lib/route-pages");
const { storedRoutes } = await import("@/lib/stored-flights");
const { default: robots } = await import("@/app/robots");
const { default: sitemap } = await import("@/app/sitemap");

const AIR = { P4: "Air Peace", EE: "Enugu Air", VK: "ValueJet", RN: "Rano Air", R4: "Rano Air" } as Record<string, string>;
/** `at` is UTC; Lagos is an hour ahead. */
const row = (no: string, at: string, price: number, priceSource: string | null, id = no + at) => ({
  id, flightNumber: no, airline: { id: no.slice(0, 2), iata: no.slice(0, 2), name: AIR[no.slice(0, 2)], logo: null }, origin: { code: "LOS" }, destination: { code: "ABV" },
  departureTime: new Date(at), arrivalTime: new Date(Date.parse(at) + 75 * 60e3), duration: 75, price, priceSource, priceCheckedAt: new Date("2098-12-01T00:00:00Z"), currency: "NGN", availableSeats: 20, aircraft: null,
});
const live = (no: string, at: string, price: number, source: string, more = {}): LiveFlight => ({
  id: no, flightNumber: no, airline: { iata: no.slice(0, 2), name: AIR[no.slice(0, 2)], logo: null }, origin: { code: "LOS" }, destination: { code: "ABV" },
  departureTime: at, arrivalTime: at, duration: 75, price, currency: "NGN", availableSeats: null, aircraft: null, source, bookable: false, ...more,
});
beforeEach(() => { db.rows = []; db.seen = []; });

describe("route addresses", () => {
  it("turns every pair of cities into an address and back", () => {
    for (const a of Object.keys(AIRPORTS)) for (const b of Object.keys(AIRPORTS)) if (a !== b) expect(parseSlug(routeSlug(a, b))).toEqual([a, b]);
    expect(routePath("PHC", "BNI")).toBe("/routes/port-harcourt-to-benin-city");
  });
  it("refuses anything else", () => {
    for (const s of ["", "lagos", "lagos-to-lagos", "lagos-to-london", "lagos-to-abuja-to-kano", "LOS-to-ABV", "lagos-to-"]) expect(parseSlug(s)).toBeNull();
  });
});

describe("what a route page says", () => {
  it("finds the lowest fare overall, by day and by airline", async () => {
    db.rows = [row("EE1420", "2099-01-08T06:00:00Z", 126301, "airline"), row("P47120", "2099-01-08T05:30:00Z", 111600, "google"), row("EE1420", "2099-01-09T06:00:00Z", 105000, "airline")];
    const r = summarise((await storedRoutes()).get("LOS-ABV")!)!;
    expect(r.lowest).toEqual({ price: 105000, date: "2099-01-09", confirmed: true });
    expect(r.byDay).toEqual([{ price: 111600, date: "2099-01-08", confirmed: false }, { price: 105000, date: "2099-01-09", confirmed: true }]);
    expect(r.airlines.map((a) => [a.name, a.lowest?.price, a.days])).toEqual([["Enugu Air", 105000, 2], ["Air Peace", 111600, 1]]);
    expect([r.first, r.last, r.minutes]).toEqual(["06:30", "07:00", 75]);
  });
  it("never shows the placeholder price of a flight without a real fare", async () => {
    db.rows = [row("P47120", "2099-01-08T05:30:00Z", 403400, null)];
    expect(summarise((await storedRoutes()).get("LOS-ABV")!)).toMatchObject({ lowest: null, byDay: [], airlines: [{ name: "Air Peace", lowest: null }] });
  });
  it("puts a late-night flight on its Lagos day", async () => {
    db.rows = [row("EE1420", "2099-01-08T23:30:00Z", 105000, "airline")];
    expect(summarise((await storedRoutes()).get("LOS-ABV")!)!.byDay[0].date).toBe("2099-01-09");
  });
  it("prefers the airline's own fare to a lower Google estimate for the same flight", async () => {
    db.rows = [row("VK216", "2099-01-08T12:05:00Z", 98000, "google", "gf_1")];
    db.seen = [{ key: "airlines:LOS-ABV:2099-01-08:VK", payload: [live("VK216", "2099-01-08T12:05:00Z", 121000, "airline-sites")] }];
    expect(summarise((await storedRoutes()).get("LOS-ABV")!)!.lowest).toEqual({ price: 121000, date: "2099-01-08", confirmed: true });
  });
  it("lists an airline once when sources use different codes for it", async () => {
    db.rows = [row("RN301", "2099-01-08T08:00:00Z", 142300, "google")];
    db.seen = [{ key: "airlines:LOS-ABV:2099-01-09:R4", payload: [live("R4303", "2099-01-09T08:00:00Z", 115000, "airline-sites")] }];
    expect(summarise((await storedRoutes()).get("LOS-ABV")!)!.airlines).toEqual([{ name: "Rano Air", iata: "RN", logo: "/rano.jpg", lowest: { price: 115000, date: "2099-01-09", confirmed: true }, days: 2 }]);
  });
  it("skips sold-out fares and past flights in saved searches", async () => {
    db.seen = [
      { key: "airlines:LOS-ABV:2099-01-08:VK", payload: [live("VK216", "2099-01-08T12:05:00Z", 121000, "airline-sites", { offers: [{ price: 121000, seats: 0 }, { price: 181000, seats: 3 }] })] },
      { key: "serpapi:LOS-ABV:2020-01-08", payload: [live("P47120", "2020-01-08T05:30:00Z", 50000, "serpapi")] },
      { key: "serpapi:KAN-ABV:2099-01-08", payload: [] },
    ];
    const routes = await storedRoutes();
    expect([...routes.keys()]).toEqual(["LOS-ABV"]);
    expect(summarise(routes.get("LOS-ABV")!)!.lowest!.price).toBe(181000);
  });
});

it("keeps crawlers away from live searches", () => {
  const rules = [robots().rules].flat();
  expect(rules.find((r) => r.userAgent === "*")!.disallow).toEqual(expect.arrayContaining(["/flights", "/api/", "/admin"]));
});

it("lists the main pages and each route with flights in the sitemap", async () => {
  db.rows = [row("EE1420", "2099-01-08T06:00:00Z", 126301, "airline")];
  expect((await sitemap()).map((p) => new URL(p.url).pathname)).toEqual(["/", "/routes", "/routes/lagos-to-abuja", "/about", "/privacy"]);
});
