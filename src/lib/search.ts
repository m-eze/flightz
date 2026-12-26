// Browser side of flight search: the shape /api/flights/search-live returns, and how to ask for it.
export interface Flight {
  id: string; flightNumber: string;
  airline: { id?: string | null; name: string; iata: string | null; logo: string | null };
  origin: { code: string }; destination: { code: string };
  departureTime: string; arrivalTime: string; duration: number; aircraft: string | null;
  bookable?: boolean; bookingUrl?: string | null; airlineUrl?: string | null; airlineOpens?: "results" | "route" | "home";
  fares?: { source: "google" | "airline"; price: number; priceUsd?: number | null; checkedAt?: string | null }[];
}
/** unsure: nothing found, but a source didn't answer, so we can't say there are no flights. */
export interface LegResult { flights: Flight[]; live: boolean; failed: boolean; unsure?: boolean }

export async function searchLeg(leg: { from: string; to: string; date: string }, pax: number, signal: AbortSignal): Promise<LegResult> {
  try {
    const res = await fetch(`/api/flights/search-live?${new URLSearchParams({ from: leg.from, to: leg.to, depart: leg.date, pax: String(pax) })}`, { signal });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || "Search failed");
    const now = new Date().toISOString();
    const flights = ((data.flights ?? []) as Flight[]).filter((f) => f.departureTime > now);
    const sources = ((data.providers ?? []) as { ok: boolean }[]);
    return { flights, live: data.source === "live", failed: false, unsure: !flights.length && sources.some((s) => !s.ok) };
  } catch (e) {
    if (signal.aborted) throw e;
    return { flights: [], live: false, failed: true };
  }
}

export const shortName = (n: string) => n.replace(/\s+(Airways|Airlines|Air Lines|Contractors|Aviation Services Ltd)$/i, "");
export const googleUrl = (f: Flight) =>
  f.bookingUrl?.includes("google.") ? f.bookingUrl : `https://www.google.com/travel/flights?q=${encodeURIComponent(`${f.flightNumber} ${f.origin.code} to ${f.destination.code}`)}`;
