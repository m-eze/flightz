// A flight search: how it's held in forms, checked, and written to the /flights URL.
import { cityName } from "./nigeria";

export type TripType = "oneway" | "return" | "multistop";
export interface Leg { from: string; to: string; date: string }
export interface Query { trip: TripType; from: string; to: string; depart: string; ret: string; pax: number; legs: Leg[] }

export const MAX_LEGS = 5;

// ---------- dates (all in Lagos time, UTC+1, no daylight saving) ----------
export const lagosToday = () => new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
export const dayLabel = (iso: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", ...opts });
export const longDay = (iso: string) => dayLabel(iso, { weekday: "long", day: "numeric", month: "long" });
const lagosIso = (isoTime: string) => new Date(Date.parse(isoTime) + 3600e3).toISOString();
/** 24-hour Lagos clock time, e.g. "06:30". */
export const clock = (isoTime: string) => lagosIso(isoTime).slice(11, 16);
export const hourOf = (isoTime: string) => { const [h, m] = clock(isoTime).split(":"); return +h + +m / 60; };
export const lagosDay = (isoTime: string) => lagosIso(isoTime).slice(0, 10);

export const naira = (n: number) => "₦" + Math.round(n).toLocaleString("en-NG");

export function parseQuery(sp: { get(k: string): string | null }): Query | null {
  const t = sp.get("trip");
  const trip: TripType = t === "return" || t === "multistop" ? t : "oneway";
  const pax = Math.min(9, Math.max(1, parseInt(sp.get("pax") || "1") || 1));
  if (trip === "multistop") {
    const dates = (sp.get("dates") || "").split(",");
    const legs = (sp.get("legs") || "").split(",").filter(Boolean).slice(0, MAX_LEGS).map((l, i) => {
      const [from = "", to = ""] = l.toUpperCase().split("-");
      return { from, to, date: dates[i] || "" };
    });
    const q: Query = { trip, from: "", to: "", depart: "", ret: "", pax, legs };
    return checkQuery(q) ? null : q;
  }
  const from = (sp.get("from") || "").toUpperCase(), to = (sp.get("to") || "").toUpperCase(), depart = sp.get("depart") || "";
  if (!from || !to || !isDate(depart)) return null;
  const ret = trip === "return" ? sp.get("return") || "" : "";
  return { trip: isDate(ret) ? "return" : "oneway", from, to, depart, ret: isDate(ret) ? ret : "", pax, legs: [] };
}
export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T12:00:00Z"));

export function queryToUrl(q: Query) {
  const p = new URLSearchParams({ trip: q.trip, pax: String(q.pax) });
  if (q.trip === "multistop") {
    p.set("legs", q.legs.map((l) => `${l.from}-${l.to}`).join(","));
    p.set("dates", q.legs.map((l) => l.date).join(","));
  } else {
    p.set("from", q.from); p.set("to", q.to); p.set("depart", q.depart);
    if (q.trip === "return" && q.ret) p.set("return", q.ret);
  }
  return `/flights?${p}`;
}

/** What's wrong with a search, in words for the person; null when it can run. */
export function checkQuery(q: Query): string | null {
  if (q.trip === "multistop") {
    if (q.legs.length < 2 || q.legs.some((l) => !l.from || !l.to || !isDate(l.date))) return "Fill in the cities and date for every flight.";
    if (q.legs.some((l) => l.from === l.to)) return "Each flight needs two different cities.";
    if (q.legs.some((l, i) => i > 0 && l.date < q.legs[i - 1].date)) return "Put the flights in date order.";
    return null;
  }
  if (!q.from || !q.to) return "Choose where you're flying from and to.";
  if (q.from === q.to) return "Choose two different cities.";
  if (!isDate(q.depart)) return "Choose the day you're leaving.";
  if (q.trip === "return" && !isDate(q.ret)) return "Choose the day you're coming back.";
  if (q.trip === "return" && q.ret < q.depart) return "Your return can't be before you leave.";
  return null;
}

/** The searches a query needs, one per flight. */
export function legsOf(q: Query): (Leg & { label: string })[] {
  if (q.trip === "multistop") return q.legs.map((l) => ({ ...l, label: `${cityName(l.from)} to ${cityName(l.to)}` }));
  const out = { from: q.from, to: q.to, date: q.depart, label: `${cityName(q.from)} to ${cityName(q.to)}` };
  return q.trip === "return" ? [out, { from: q.to, to: q.from, date: q.ret, label: `${cityName(q.to)} to ${cityName(q.from)}` }] : [out];
}

/** Move one flight to another day, keeping the others in order. */
export function withLegDate(q: Query, i: number, date: string): Query {
  if (q.trip === "multistop") return { ...q, legs: q.legs.map((l, j) => (j === i || (j > i && l.date < date) ? { ...l, date } : l)) };
  if (i === 1) return { ...q, ret: date };
  return { ...q, depart: date, ret: q.ret && q.ret < date ? date : q.ret };
}
