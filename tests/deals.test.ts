import { describe, expect, it } from "vitest";
import { dealsFor, dealState, parseDeal, type Deal } from "@/lib/deals";

const typed = {
  airlineId: "a1", title: "Fares from ₦50,000", conditions: "Book 60 days ahead.", code: "", url: "https://www.greenafrica.com/blog/offer",
  routes: ["LOS-ABV"], bookFrom: "2026-12-26", bookTo: "2027-01-09", flyFrom: "2027-03-10", flyTo: "", published: true,
};
const deal: Deal = { ...typed, id: "d1", code: null, flyTo: null, airline: { name: "Green Africa Airways", iata: "Q9", logo: null } };
const trip = { airline: { name: "Green Africa", iata: "Q9" }, from: "LOS", to: "ABV", date: "2027-03-10" };

describe("parseDeal", () => {
  it("cleans a good deal", () => {
    expect(parseDeal({ ...typed, title: "  Sale ", code: "travel2geda", routes: ["LOS-ABV", "LOS-ABV"] }))
      .toEqual({ deal: { ...typed, title: "Sale", code: "TRAVEL2GEDA", flyTo: null } });
  });
  it("stays a draft unless published is exactly true", () => {
    expect(parseDeal({ ...typed, published: "true" })).toMatchObject({ deal: { published: false } });
  });
  it.each([
    ["nothing", null], ["no airline", { ...typed, airlineId: "" }], ["long offer", { ...typed, title: "x".repeat(61) }], ["no conditions", { ...typed, conditions: " " }],
    ["code with a space", { ...typed, code: "A B" }], ["http link", { ...typed, url: "http://a.com/x" }], ["script link", { ...typed, url: "javascript:alert(1)" }],
    ["no last booking day", { ...typed, bookTo: "" }], ["booking days reversed", { ...typed, bookTo: "2026-12-25" }],
    ["travel days reversed", { ...typed, flyTo: "2027-03-09" }], ["unknown airport", { ...typed, routes: ["LOS-XXX"] }], ["same city twice", { ...typed, routes: ["LOS-LOS"] }],
  ])("refuses %s", (_, b) => expect(parseDeal(b)).toHaveProperty("error"));
  it.todo("refuses a day that doesn't exist, such as 30 February (isDate in trip.ts accepts it)");
});

describe("which flights a deal shows on", () => {
  const shown = (t = {}, today = "2027-01-01", d = {}) => dealsFor([{ ...deal, ...d }], { ...trip, ...t }, today).length === 1;
  it("matches the airline under either of its names", () => expect(shown()).toBe(true));
  it("needs the right airline, direction and travel day", () => {
    expect(shown({ airline: { name: "Air Peace", iata: "P4" } })).toBe(false);
    expect(shown({ from: "ABV", to: "LOS" })).toBe(false);
    expect(shown({ date: "2027-03-09" })).toBe(false);
  });
  it("covers every route when none is chosen", () => expect(shown({ from: "ABV", to: "LOS" }, "2027-01-01", { routes: [] })).toBe(true));
  it("runs up to and including the last booking day", () => {
    expect(shown({}, "2027-01-09")).toBe(true);
    expect(shown({}, "2027-01-10")).toBe(false);
    expect(shown({}, "2026-12-25")).toBe(false);
  });
});

it("dealState names each stage", () => {
  const at = (today: string, published = true) => dealState({ ...deal, published }, today);
  expect([at("2026-12-25"), at("2026-12-26"), at("2026-12-26", false), at("2027-01-10")]).toEqual(["Scheduled", "Live", "Draft", "Ended"]);
});
