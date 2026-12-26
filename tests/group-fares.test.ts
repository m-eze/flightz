// Airlines that price one traveller at a time are asked again when the cheap seats can't take the whole party.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveFlight } from "@/lib/flight-providers";

const saved = vi.hoisted(() => new Map<string, { payload: unknown; expiresAt: Date }>());
vi.mock("@/lib/prisma", () => ({ prisma: { liveSearchCache: {
  findUnique: async ({ where }: { where: { key: string } }) => saved.get(where.key) ?? null,
  upsert: async ({ create }: { create: { key: string; payload: unknown; expiresAt: Date } }) => { saved.set(create.key, { ...create, payload: JSON.parse(JSON.stringify(create.payload)) }); },
} } }));
vi.mock("@/lib/flight-providers/database", () => ({ databaseProvider: { id: "database", isConfigured: () => true, search: async () => [] }, isGoogleRow: () => false }));
vi.stubEnv("FLIGHT_PROVIDERS", "");

const { dedupe, searchFlights } = await import("@/lib/flight-providers");
const { videcomClass } = await import("@/lib/flight-providers/airline-sites");
const { shownFare } = await import("@/lib/fares");

// Written the way the airlines' pages were on 26 Dec 2026.
const panel = (name: string, price: number | null, seats?: number) =>
  `<div tabindex='0' class="panel panel-default ${price ? "" : "panel-danger disabled"}" data-fareid="" data-classband="${name}" > <h4>${name}</h4>${price ? `<span data-original-amount='${price}'>` : "<b>Sold&nbsp;out</b>"}${seats ? `<b>Only ${seats} seats left</b>` : ""}</div>`;
const row = (number: string, price: number, panels: string) =>
  `<div id="flt_row_0_1" Class="row"><div class="time">07:00</div><span>Non-stop</span><div class="flightnumber">${number}</div><div class="time">08:15</div><div Class="fare-price-small price-display-ngn" data-original-amount='${price}'>${price}</div>${panels}</div>`;

type Site = (pax: number) => string | null; // null = doesn't answer
/** Pretend airline sites; counts how often each is asked, and for how many travellers. */
function sites(by: { UN?: Site; VM?: Site; R4?: Site }) {
  const asked: string[] = [], party = new Map<string, number>();
  vi.stubGlobal("fetch", async (url: string, o?: { body?: string }) => {
    const id = url.includes("flyunitednigeria") ? "UN" : url.includes("MaxAir") ? "VM" : url.includes("RanoAir") ? "R4" : null;
    const site = id && by[id];
    if (!site) throw new Error("off");
    if (url.includes("requirementsBS")) return new Response(`<input name="VarsSessionID" value="${id}-${Math.random()}">`);
    const session = url.split("VarsSessionID=")[1];
    if (url.includes("GetFlightAvailability")) {
      const pax = Number(JSON.parse(o!.body!).FormData.Adults);
      asked.push(`${id} x${pax}`); party.set(session, pax);
      if (site(pax) == null) throw new Error("no answer");
      return Response.json({ d: { Result: "OK", Data: "" } });
    }
    return Response.json({ d: { Result: "OK", Data: site(party.get(session)!) } });
  });
  return asked;
}
const go = (pax: number) => searchFlights({ from: "LOS", to: "ABV", depart: "2099-01-08", pax });
const fares = (r: { flights: LiveFlight[] }) => Object.fromEntries(r.flights.map((f) => [f.flightNumber, f.price]));

const rano: Site = (pax) => row("R42001", pax > 1 ? 155000 : 135000, pax > 1 ? panel("Economy", 155000) : panel("Economy", 135000, 1));
const max: Site = (pax) => pax > 1 ? row("VM1640", 290000, panel("Economy", null) + panel("Business", 290000, 4)) : row("VM1640", 128000, panel("Economy", 128000, 4) + panel("Business", 290000, 4));

describe("reading an airline's page", () => {
  it("takes the seats and cabin of the class the headline price belongs to", () => {
    expect(videcomClass(panel("Economy Promo", null) + panel("Economy Saver", 120000, 3) + panel("Economy Flex", 231000), 120000)).toEqual({ seats: 3 });
    expect(videcomClass(panel("Economy Saver", null) + panel("Premium Economy", 295500, 2), 295500)).toEqual({ seats: 2, cabin: "Premium economy" });
    expect(videcomClass(panel("Economy", null) + panel("Business Class", 330000), 330000)).toEqual({ seats: null, cabin: "Business" });
  });
  it("says nothing about seats when the page looks different", () => {
    expect(videcomClass("<p>new design</p>", 120000)).toEqual({ seats: null });
  });
});

describe("group fares", () => {
  beforeEach(() => { saved.clear(); vi.spyOn(console, "warn").mockImplementation(() => {}); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("asks only the airline whose cheap seats are too few, once per party size", async () => {
    const asked = sites({ R4: rano, VM: max });
    expect(fares(await go(1))).toEqual({ R42001: 135000, VM1640: 128000 });
    expect(asked.sort()).toEqual(["R4 x1", "VM x1"]);
    expect(fares(await go(4))).toEqual({ R42001: 155000, VM1640: 128000 }); // Max Air still has 4 at the low fare
    expect(asked.splice(2)).toEqual(["R4 x4"]);
    expect(fares(await go(4))).toEqual({ R42001: 155000, VM1640: 128000 });
    expect(asked).toHaveLength(2); // all saved
    expect(fares(await go(1))).toEqual({ R42001: 135000, VM1640: 128000 }); // one traveller's fare is untouched
  });
  it("prices a group's very first search correctly", async () => {
    const asked = sites({ R4: rano });
    expect(fares(await go(4))).toEqual({ R42001: 155000 });
    expect(asked).toEqual(["R4 x1", "R4 x4"]);
  });
  it("marks a business fare, through to what the ticket shows", async () => {
    sites({ VM: max });
    expect((await go(5)).flights).toEqual([]); // only 4 business seats: nothing for five
    sites({ VM: (pax) => (pax > 1 ? row("VM1640", 330000, panel("Economy", null) + panel("Business", 330000)) : max(1)) });
    saved.clear();
    const [g] = (await go(5)).flights;
    expect(shownFare(g)).toMatchObject({ price: 330000, confirmed: true, cabin: "Business" });
    expect(shownFare(dedupe([{ ...g, fares: undefined, cabin: undefined }])[0])).not.toHaveProperty("cabin");
  });
  it("lists the flight without a fare when the airline doesn't answer, and tries again next time", async () => {
    let up = false;
    sites({ R4: (pax) => (pax > 1 && !up ? null : rano(pax)) });
    const down = await go(4);
    expect(fares(down)).toEqual({ R42001: null });
    expect(shownFare(down.flights[0])).toBeNull();
    up = true;
    expect(fares(await go(4))).toEqual({ R42001: 155000 });
  });
});
