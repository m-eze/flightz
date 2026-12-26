// Choosing a flight each way on return and multi-city trips, and adding them up.
import { describe, expect, it } from "vitest";
import { keepPicks, leavesTooEarly, pickedFlight, readPicks, tripTotal, withPicks } from "@/lib/picks";
import type { Flight } from "@/lib/search";
import { legsOf, parseQuery, queryToUrl, withLegDate } from "@/lib/trip";

const f = (flightNumber: string, dep: string, arr: string, fares: Flight["fares"] = []): Flight => ({
  id: flightNumber, flightNumber, airline: { name: "X", iata: "XX", logo: null }, origin: { code: "LOS" }, destination: { code: "ABV" },
  departureTime: `2099-01-${dep}:00.000Z`, arrivalTime: `2099-01-${arr}:00.000Z`, duration: 75, aircraft: null, fares,
});
const air = (price: number) => ({ source: "airline" as const, price }), goo = (price: number) => ({ source: "google" as const, price });
const out = f("UN504", "08T06:00", "08T07:15", [air(126000), goo(110000)]), back = f("P47120", "10T06:00", "10T07:15", [goo(100000)]), bare = f("W3740", "10T09:00", "10T10:15");

describe("choices in the address", () => {
  it("survive a round trip, one place per flight", () => {
    const url = withPicks("/flights?trip=return&pax=1", [null, "UN504"]);
    expect(readPicks(new URLSearchParams(url.split("?")[1]), 2)).toEqual([null, "UN504"]);
    expect(withPicks(url, [null, null])).toBe("/flights?trip=return&pax=1");
  });
  it("ignore anything that isn't a flight number, and extra places", () => {
    expect(readPicks(new URLSearchParams("pick=<b>,p4 07120,UN504"), 2)).toEqual([null, "P47120"]);
    expect(readPicks(new URLSearchParams(""), 2)).toEqual([null, null]);
  });
  it("aren't added to a one-way search", () => { expect(withPicks("/flights?trip=oneway", ["UN504"])).toBe("/flights?trip=oneway"); });
  it("find the flight however its number is written", () => {
    expect(pickedFlight([f("UN0504", "08T06:00", "08T07:15")], "UN504")?.id).toBe("UN0504");
    expect(pickedFlight([out], "UN999")).toBeNull();
    expect(pickedFlight(undefined, "UN504")).toBeNull();
  });
});

describe("changing the search", () => {
  const q = parseQuery(new URLSearchParams("trip=return&from=LOS&to=ABV&depart=2099-01-08&return=2099-01-10&pax=1"))!;
  const picks = ["UN504", "P47120"];
  it("keeps the flight out when only the way back moves", () => { expect(keepPicks(legsOf(q), picks, legsOf(withLegDate(q, 1, "2099-01-11")))).toEqual(["UN504", null]); });
  it("drops both when moving the first day pushes the second", () => { expect(keepPicks(legsOf(q), picks, legsOf(withLegDate(q, 0, "2099-01-12")))).toEqual([null, null]); });
  it("keeps both for another number of travellers, and drops them for other cities", () => {
    expect(keepPicks(legsOf(q), picks, legsOf({ ...q, pax: 4 }))).toEqual(picks);
    expect(keepPicks(legsOf(q), picks, legsOf({ ...q, to: "PHC" }))).toEqual([null, null]);
  });
  it("doesn't change what gets searched", () => { expect(queryToUrl(parseQuery(new URLSearchParams(withPicks(queryToUrl(q), picks).split("?")[1]))!)).toBe(queryToUrl(q)); });
});

describe("the trip's total", () => {
  it("adds the fares shown on the tickets, for everyone travelling", () => {
    expect(tripTotal([out, back], 1)).toEqual({ total: 226000, priced: 2, estimate: true, unpriced: 0, chosen: 2 });
    expect(tripTotal([out, null], 4)).toEqual({ total: 504000, priced: 1, estimate: false, unpriced: 0, chosen: 1 });
  });
  it("leaves out, and counts, flights without a fare", () => { expect(tripTotal([out, bare], 1)).toMatchObject({ total: 126000, unpriced: 1 }); });
  it("is empty when nothing is chosen", () => { expect(tripTotal([null, null], 2)).toMatchObject({ total: 0, chosen: 0, estimate: false }); });
});

describe("order of flights", () => {
  it("spots a flight that leaves before the one ahead lands, even past a gap", () => {
    const late = f("A1", "08T17:00", "08T18:15"), early = f("B2", "08T08:00", "08T09:15");
    expect([0, 1].map((i) => leavesTooEarly([late, early], i))).toEqual([false, true]);
    expect(leavesTooEarly([late, null, early], 2)).toBe(true);
    expect(leavesTooEarly([out, back], 1)).toBe(false);
    expect(leavesTooEarly([null, back], 1)).toBe(false);
  });
});
