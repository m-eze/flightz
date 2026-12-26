// Provider-agnostic live flight search.
// Each external supplier (Tiqwa, FlyRail, Tripgic, ...) implements FlightProvider
// and maps its own response into LiveFlight. The route never knows supplier details.

export interface SearchParams {
  from: string; // IATA airport code, e.g. "LOS"
  to: string; // e.g. "ABV"
  depart: string; // YYYY-MM-DD (Lagos local date)
  pax: number;
}

export interface Fare {
  source: "google" | "airline";
  price: number; // NGN per person
  priceUsd?: number | null;
  checkedAt?: string | null; // when we saw it (null = just now)
  cabin?: Cabin; // set when the cheapest seat isn't in economy
}

export type Cabin = "Business" | "Premium economy";

/** One fare class of a flight, and the seats left at that fare (null = not told). */
export interface Offer { price: number; seats: number | null }

export interface LiveFlight {
  id: string; // unique within its provider
  flightNumber: string; // e.g. "P47120"
  airline: { id?: string | null; iata: string; name: string; logo: string | null }; // id = our Airline.id when known
  origin: { code: string; name?: string; city?: string };
  destination: { code: string; name?: string; city?: string };
  departureTime: string; // ISO 8601
  arrivalTime: string; // ISO 8601
  duration: number; // minutes
  price: number | null; // null = the source lists the flight without a fare (book with the airline)
  priceUsd?: number | null; // original fare when converted from US dollars (Google Flights)
  currency: string; // "NGN"
  availableSeats: number | null; // at this price; null = not told, or plenty
  cabin?: Cabin;
  aircraft: string | null;
  source: string; // provider id
  bookable: boolean; // true if the provider can book this offer
  bookingUrl?: string | null; // where to book when we can't (e.g. Google Flights)
  airlineUrl?: string | null; // the airline's own website, on this search where it allows that
  airlineOpens?: "results" | "route" | "home"; // what airlineUrl opens on (see lib/airline-sites.ts)
  fareSource?: "airline" | "google" | null; // for database flights: where the fare came from (null = no real fare)
  fareCheckedAt?: string | null;
  offers?: Offer[]; // every fare class on sale; searchFlights picks the one that seats everyone (see forParty)
  fares?: Fare[]; // every known price for this flight, cheapest first (filled by dedupe)
}

export interface FlightProvider {
  id: string;
  /** Airline code, when this source is one airline's own site. Those share the id "airlines". */
  airline?: string;
  name: string;
  /** True when the env vars this provider needs are present. */
  isConfigured(): boolean;
  search(params: SearchParams, signal: AbortSignal): Promise<LiveFlight[]>;
  /** The same flights priced for the whole party. For airlines whose search prices a single traveller. */
  searchGroup?(params: SearchParams, signal: AbortSignal): Promise<LiveFlight[]>;
}

export interface ProviderOutcome {
  provider: string;
  ok: boolean;
  count: number;
  ms: number;
  error?: string;
  cached?: boolean;
}
