// What a route page ("Lagos to Abuja flights") says, worked out from the flights we've stored.
import type { LiveFlight } from "./flight-providers/types";
import { shownFare } from "./fares";
import { AIRPORTS, cityName } from "./nigeria";
import { lagosDay } from "./trip";

export interface DayFare { price: number; date: string; confirmed: boolean }
export interface RouteAirline { name: string; iata: string; logo: string | null; lowest: DayFare | null; days: number }
export interface RouteSummary { lowest: DayFare | null; byDay: DayFare[]; airlines: RouteAirline[]; minutes: number; first: string; last: string }

const citySlug = (code: string) => cityName(code).toLowerCase().replace(/\s+/g, "-");
const BY_SLUG = new Map(Object.keys(AIRPORTS).map((code) => [citySlug(code), code]));

export const routeSlug = (from: string, to: string) => `${citySlug(from)}-to-${citySlug(to)}`;
export const routePath = (from: string, to: string) => `/routes/${routeSlug(from, to)}`;
/** "lagos-to-abuja" -> ["LOS", "ABV"]; null when it isn't two different cities we know. */
export function parseSlug(slug: string): [string, string] | null {
  const [from, to, ...rest] = slug.split("-to-").map((s) => BY_SLUG.get(s));
  return from && to && from !== to && !rest.length ? [from, to] : null;
}

const cheaper = (a: DayFare | null | undefined, b: DayFare) => (!a || b.price < a.price ? b : a);

/** One route's flights, each listed once (see dedupe). Null when there are none. */
export function summarise(flights: LiveFlight[]): RouteSummary | null {
  if (!flights.length) return null;
  let lowest: DayFare | null = null;
  const byDay = new Map<string, DayFare>();
  const airlines = new Map<string, RouteAirline & { on: Set<string> }>();
  // In time order, so equal fares keep the earliest day.
  for (const f of [...flights].sort((a, b) => a.departureTime.localeCompare(b.departureTime))) {
    const date = lagosDay(f.departureTime), fare = shownFare(f);
    const a = airlines.get(f.airline.name) ?? { name: f.airline.name, iata: f.airline.iata, logo: f.airline.logo, lowest: null, days: 0, on: new Set<string>() };
    airlines.set(f.airline.name, a);
    a.on.add(date);
    a.logo ??= f.airline.logo;
    if (!fare) continue;
    const d: DayFare = { price: fare.price, date, confirmed: fare.confirmed };
    lowest = cheaper(lowest, d);
    a.lowest = cheaper(a.lowest, d);
    byDay.set(date, cheaper(byDay.get(date), d));
  }
  // Clock times, whatever the day; the middle duration, so one odd entry doesn't count.
  const times = flights.map((f) => new Date(Date.parse(f.departureTime) + 3600e3).toISOString().slice(11, 16)).sort();
  const lengths = flights.map((f) => f.duration).sort((a, b) => a - b);
  return {
    lowest,
    byDay: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)),
    airlines: [...airlines.values()].map(({ on, ...a }) => ({ ...a, days: on.size }))
      .sort((a, b) => (a.lowest?.price ?? Infinity) - (b.lowest?.price ?? Infinity) || a.name.localeCompare(b.name)),
    minutes: lengths[Math.floor(lengths.length / 2)],
    first: times[0], last: times.at(-1)!,
  };
}
