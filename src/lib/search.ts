// Browser side of flight search: the shape /api/flights/search-live returns, and how to ask for it.
import { normNumber } from "./flight-number";
import { lagosDay } from "./trip";

export interface Flight {
  id: string; flightNumber: string;
  airline: { id?: string | null; name: string; iata: string | null; logo: string | null };
  origin: { code: string }; destination: { code: string };
  departureTime: string; arrivalTime: string; duration: number; aircraft: string | null;
  bookable?: boolean; bookingUrl?: string | null; airlineUrl?: string | null; airlineOpens?: "results" | "route" | "home";
  fares?: { source: "google" | "airline"; price: number; priceUsd?: number | null; checkedAt?: string | null; cabin?: string }[];
}
/**
 * unsure: nothing found, but a source didn't answer, so we can't say there are no flights.
 * pending: what's been found so far; more flights and fares are on their way.
 */
export interface LegResult { flights: Flight[]; live: boolean; failed: boolean; unsure?: boolean; pending?: boolean }

const flightKey = (f: Flight) => `${normNumber(f.flightNumber)}|${lagosDay(f.departureTime)}`;
/** A flight keeps the id it was first shown with, so a picked flight stays picked when more results arrive. */
export function keepIds(before: Flight[], after: Flight[]): Flight[] {
  const ids = new Map(before.map((f) => [flightKey(f), f.id]));
  return after.map((f) => (f.bookable ? f : { ...f, id: ids.get(flightKey(f)) ?? f.id })); // our own booking page needs the real id
}

type Answer = { error?: string; partial?: boolean; flights?: Flight[]; source?: string; providers?: { ok: boolean }[] };

/** onEarly gets the flights found so far, each time another source answers. */
export async function searchLeg(leg: { from: string; to: string; date: string }, pax: number, signal: AbortSignal, onEarly?: (r: LegResult) => void): Promise<LegResult> {
  let early: LegResult | null = null;
  const read = (line: string): LegResult => {
    const data = JSON.parse(line) as Answer;
    if (data.error) throw new Error(data.error);
    const now = new Date().toISOString();
    const flights = (data.flights ?? []).filter((f) => f.departureTime > now);
    return {
      flights: early ? keepIds(early.flights, flights) : flights, live: data.source === "live", failed: false,
      ...(data.partial ? { pending: true } : { unsure: !flights.length && (data.providers ?? []).some((s) => !s.ok) }),
    };
  };
  try {
    const res = await fetch(`/api/flights/search-live?${new URLSearchParams({ from: leg.from, to: leg.to, depart: leg.date, pax: String(pax), stream: "1" })}`, { signal });
    if (!res.ok || !res.body) throw new Error("Search failed");
    const body = res.body.getReader(), text = new TextDecoder();
    for (let rest = ""; ;) {
      const { done, value } = await body.read();
      rest += done ? text.decode() : text.decode(value, { stream: true });
      const lines = rest.split("\n");
      rest = lines.pop()!;
      for (const line of lines) {
        const r = read(line);
        if (!r.pending) return r;
        if (r.flights.length) { early = r; onEarly?.(r); }
      }
      if (done) throw new Error("The answer stopped early");
    }
  } catch (e) {
    if (signal.aborted) throw e;
    // Keep what's already on the page, with the note that we couldn't reach everyone.
    return early ? { ...(early as LegResult), live: false, pending: false } : { flights: [], live: false, failed: true };
  }
}

export const shortName = (n: string) => n.replace(/\s+(Airways|Airlines|Air Lines|Contractors|Aviation Services Ltd)$/i, "");
export const googleUrl = (f: Flight) =>
  f.bookingUrl?.includes("google.") ? f.bookingUrl : `https://www.google.com/travel/flights?q=${encodeURIComponent(`${f.flightNumber} ${f.origin.code} to ${f.destination.code}`)}`;
