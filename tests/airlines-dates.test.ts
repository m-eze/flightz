import { afterEach, expect, it, vi } from "vitest";
import { airlineLink, siteKey } from "@/lib/airline-sites";
import { usdToNgn } from "@/lib/fx";
import { addDays, lagosToday } from "@/lib/trip";

afterEach(() => { vi.useRealTimers(); });

it("siteKey finds an airline by name, then by code", () => {
  expect(siteKey({ name: " AIR PEACE " })).toBe("flyairpeace.com");
  expect(siteKey({ name: "United Nigeria", iata: "UN" })).toBe(siteKey({ name: "United Nigeria Airlines", iata: "U5" }));
  expect(siteKey({ name: "Someone New", iata: "p4" })).toBe("flyairpeace.com");
  expect(siteKey({ name: "Someone New", iata: "ZZ" })).toBeNull();
});

it("airlineLink fills in as much of the search as each airline allows", () => {
  const trip = { from: "LOS", to: "ABV", date: "2027-01-10", pax: 2 };
  const peace = airlineLink({ name: "Air Peace" }, trip)!, q = new URL(peace.url).searchParams;
  expect(peace.opens).toBe("results");
  expect([q.get("depPort"), q.get("arrPort"), q.get("departureDate"), q.get("passengerQuantities[0][quantity]")]).toEqual(["LOS", "ABV", "10.01.2027", "2"]);
  expect(airlineLink({ name: "Enugu Air" }, trip)?.opens).toBe("route");
  expect(airlineLink({ name: "Overland Airways" }, trip)?.opens).toBe("home");
  expect(airlineLink({ name: "Someone New" }, trip)).toBeNull();
});

it("lagosToday changes at midnight in Lagos, an hour before UTC", () => {
  vi.useFakeTimers();
  vi.setSystemTime("2026-12-31T22:59:59Z"); expect(lagosToday()).toBe("2026-12-31");
  vi.setSystemTime("2026-12-31T23:00:00Z"); expect(lagosToday()).toBe("2027-01-01");
});

it("addDays crosses months and leap days", () => {
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
});

it("dollar fares round to the nearest ₦100", () => expect(usdToNgn(71, 1433)).toBe(101700));
