// The flight chosen for each part of a return or multi-city trip. Kept in the address as
// pick=P47120,UN504 (one place per flight, empty = not chosen), so a refresh or a shared link keeps it.
import { shownFare } from "./fares";
import { normNumber } from "./flight-number";
import type { Flight } from "./search";
import type { Leg } from "./trip";

export type Picks = (string | null)[];

export function readPicks(sp: { get(k: string): string | null }, legs: number): Picks {
  const given = (sp.get("pick") || "").split(",");
  return Array.from({ length: legs }, (_, i) => { const n = normNumber(given[i] ?? ""); return /^[A-Z0-9]{2}\d{1,5}[A-Z]?$/.test(n) ? n : null; });
}

export function withPicks(url: string, picks: Picks): string {
  const [path, qs = ""] = url.split("?"), p = new URLSearchParams(qs);
  if (picks.length > 1 && picks.some(Boolean)) p.set("pick", picks.map((n) => n ?? "").join(",")); else p.delete("pick");
  return `${path}?${p}`;
}

/** After the search changes, a choice stands only where the cities and the day are the same. */
export const keepPicks = (before: Leg[], picks: Picks, after: Leg[]): Picks =>
  after.map((l, i) => { const b = before[i]; return b && b.from === l.from && b.to === l.to && b.date === l.date ? picks[i] ?? null : null; });

export const pickedFlight = (flights: Flight[] | undefined, pick: string | null) =>
  (pick && flights?.find((f) => normNumber(f.flightNumber) === pick)) || null;

/** estimate: part of the total is a Google price. unpriced: chosen flights whose fare we don't know, left out of it. */
export function tripTotal(flights: (Flight | null)[], pax: number) {
  const chosen = flights.filter((f) => f !== null), fares = chosen.map(shownFare);
  return {
    total: fares.reduce((sum, f) => sum + (f?.price ?? 0), 0) * pax, priced: fares.filter(Boolean).length,
    estimate: fares.some((f) => f && !f.confirmed), unpriced: fares.filter((f) => !f).length, chosen: chosen.length,
  };
}

/** True where a chosen flight leaves before the one chosen ahead of it has landed. */
export const leavesTooEarly = (flights: (Flight | null)[], i: number) => {
  const f = flights[i], before = flights.slice(0, i).filter((x) => x !== null).at(-1);
  return !!f && !!before && Date.parse(f.departureTime) < Date.parse(before.arrivalTime);
};
