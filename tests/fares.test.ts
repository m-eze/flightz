// How the same flight, seen by Google, the airline's site and our stored timetable, becomes one card.
import { describe, expect, it } from "vitest";
import { shownFare } from "@/lib/fares";
import { byPrice, dedupe, type LiveFlight } from "@/lib/flight-providers";

const flight = (x: Partial<LiveFlight> = {}): LiveFlight => ({
  id: "x", flightNumber: "P47120", airline: { iata: "P4", name: "Air Peace", logo: null },
  origin: { code: "LOS" }, destination: { code: "ABV" },
  departureTime: "2027-01-10T06:00:00.000Z", arrivalTime: "2027-01-10T07:15:00.000Z", duration: 75,
  price: null, currency: "NGN", availableSeats: null, aircraft: null, source: "serpapi", bookable: false, ...x,
});
const google = (price: number | null, x: Partial<LiveFlight> = {}) => flight({ id: "g", price, priceUsd: price && price / 1500, ...x });
const airline = (price: number | null, x: Partial<LiveFlight> = {}) => flight({ id: "a", source: "airline-sites", price, ...x });
const stored = (price: number | null, x: Partial<LiveFlight> = {}) =>
  flight({ id: "d", source: "database", price, fareSource: price ? "google" : null, fareCheckedAt: price ? "2027-01-08T05:00:00.000Z" : null, ...x });

describe("dedupe", () => {
  it("joins one flight from two sources and keeps both fares, cheapest first", () => {
    const [f, ...rest] = dedupe([google(120000), airline(105000)]);
    expect(rest).toEqual([]);
    expect(f.price).toBe(105000);
    expect(f.fares?.map((x) => [x.source, x.price])).toEqual([["airline", 105000], ["google", 120000]]);
  });

  it("keeps Google's dollar price beside the merged fare", () => {
    expect(dedupe([google(90000), airline(105000)])[0].priceUsd).toBe(60);
    expect(dedupe([google(120000), airline(105000)])[0]).toMatchObject({ price: 105000, priceUsd: 80 });
    expect(dedupe([airline(105000)])[0].priceUsd).toBeNull();
  });

  it("treats P4 7120, p47120 and P407120 as the same flight number", () => {
    expect(dedupe([google(1000, { flightNumber: "P4 7120" }), airline(1000, { flightNumber: "p47120" }), stored(1000, { flightNumber: "P407120" })])).toHaveLength(1);
  });

  it("keeps different flight numbers and different days apart", () => {
    expect(dedupe([google(1000), google(1000, { flightNumber: "P47121" }), google(1000, { departureTime: "2027-01-11T06:00:00.000Z" })])).toHaveLength(3);
  });

  it("uses the Lagos day, not the UTC day", () => {
    // 00:30 and 06:00 on 10 January in Lagos; the first is still the 9th in UTC.
    expect(dedupe([google(1000, { departureTime: "2027-01-09T23:30:00.000Z" }), airline(1000, { departureTime: "2027-01-10T05:00:00.000Z" })])).toHaveLength(1);
    // 22:30 and 00:30 in Lagos are different days, though both are the 9th in UTC.
    expect(dedupe([google(1000, { departureTime: "2027-01-09T21:30:00.000Z" }), airline(1000, { departureTime: "2027-01-09T23:30:00.000Z" })])).toHaveLength(2);
  });

  it("prefers a fare just checked to a stored one from the same source, even if it costs more", () => {
    for (const order of [[google(130000), stored(99000)], [stored(99000), google(130000)]]) {
      const [f] = dedupe(order);
      expect(f.price).toBe(130000);
      expect(f.fares).toEqual([expect.objectContaining({ source: "google", price: 130000, checkedAt: null })]);
    }
  });

  it("keeps the cheaper of two fresh fares from one source", () => {
    expect(dedupe([airline(110000), airline(95000)])[0].fares?.map((x) => x.price)).toEqual([95000]);
  });

  it("keeps a stored fare, with the day it was checked, when the live sources have none", () => {
    const [f] = dedupe([google(null), stored(99000)]);
    expect(f.price).toBe(99000);
    expect(f.fares?.[0].checkedAt).toBe("2027-01-08T05:00:00.000Z");
  });

  it("never treats a stored price without a source as a fare", () => {
    expect(dedupe([stored(50000, { fareSource: null }), airline(105000)])[0].price).toBe(105000);
    expect(dedupe([stored(50000, { fareSource: null })])[0].fares).toEqual([]);
  });

  it("keeps a flight nobody has a fare for", () => {
    const [f] = dedupe([google(null)]);
    expect(f.price).toBeNull();
    expect(f.fares).toEqual([]);
  });

  it("takes times from a live source, and fills in the aircraft and seats from any source", () => {
    const late = { departureTime: "2027-01-10T06:20:00.000Z", arrivalTime: "2027-01-10T07:40:00.000Z", duration: 80 };
    const [f] = dedupe([stored(99000, { aircraft: "Embraer 195" }), google(null, { ...late, availableSeats: 4 })]);
    expect(f).toMatchObject({ ...late, aircraft: "Embraer 195", availableSeats: 4 });
  });

  it("keeps our own price on a flight sold here", () => {
    expect(dedupe([stored(100000, { bookable: true, fareSource: "airline" }), google(80000)])[0]).toMatchObject({ bookable: true, price: 100000 });
  });

  it("lists the cheapest first and flights without a fare last", () => {
    const list = dedupe([google(null, { flightNumber: "P41" }), google(300, { flightNumber: "P42" }), google(100, { flightNumber: "P43" })]);
    expect(list.map((f) => f.price)).toEqual([100, 300, null]);
  });

  it("leaves the flights it was given unchanged", () => {
    const given = [google(120000), airline(105000)], before = structuredClone(given);
    dedupe(given);
    expect(given).toEqual(before);
  });
});

it("byPrice puts missing fares last", () => {
  expect([{ price: null }, { price: 2 }, { price: 1 }, { price: null }].sort(byPrice).map((x) => x.price)).toEqual([1, 2, null, null]);
});

it("shownFare leads with the airline's own fare, even when Google's is lower", () => {
  expect(shownFare(dedupe([google(90000), airline(105000)])[0])).toEqual({ price: 105000, confirmed: true, checkedAt: null, google: 90000 });
  expect(shownFare(dedupe([google(90000)])[0])).toMatchObject({ price: 90000, confirmed: false, google: null });
  expect(shownFare(dedupe([google(null)])[0])).toBeNull();
});
