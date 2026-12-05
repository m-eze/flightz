// Google Flights data via SerpApi (https://serpapi.com/google-flights-api).
// Search only: NFlightz cannot book these; users go to Google Flights / the airline.
// Notes from real responses (LOS->ABV, Nov 2026):
//  - currency=NGN is rejected ("Unsupported NGN"), so we ask for USD and convert.
//  - Results mix nonstop, multi-day domestic connections and international
//    detours (e.g. via Casablanca). We request nonstop only (stops=1), which
//    matches how NFlightz models flights (one row = one direct flight).
//  - Airlines without online fares on Google (e.g. Aero, ValueJet) may be missing.
import { ngnPerUsd, usdToNgn } from "@/lib/fx";
import type { FlightProvider, LiveFlight, SearchParams } from "./types";

const ENDPOINT = "https://serpapi.com/search";

interface SerpSegment {
  departure_airport: { name: string; id: string; time: string }; // "2026-12-03 17:00" local
  arrival_airport: { name: string; id: string; time: string };
  duration: number;
  airplane?: string;
  airline: string;
  airline_logo?: string;
  flight_number: string; // "Q9 302"
}
interface SerpItinerary {
  flights: SerpSegment[];
  total_duration: number;
  price?: number; // USD; absent when Google shows "Price unavailable"
  booking_token?: string;
}

// Google's airline names -> the names NFlightz uses (seen in real responses).
const AIRLINE_ALIASES: Record<string, string> = {
  valuejet: "ValueJet",
  "aero nigeria": "Aero Contractors",
};
const airlineName = (n: string) => AIRLINE_ALIASES[n.trim().toLowerCase()] ?? n;

// Nigeria is UTC+1 all year (no DST); Google returns local wall-clock times.
const lagosIso = (t: string) => new Date(`${t.replace(" ", "T")}:00+01:00`).toISOString();

export const serpapiProvider: FlightProvider = {
  id: "serpapi",
  name: "Google Flights (SerpApi)",
  isConfigured: () => !!process.env.SERPAPI_KEY,
  async search({ from, to, depart }: SearchParams, signal: AbortSignal): Promise<LiveFlight[]> {
    const qs = new URLSearchParams({
      engine: "google_flights",
      departure_id: from,
      arrival_id: to,
      outbound_date: depart,
      type: "2", // one way
      stops: "1", // nonstop only
      adults: "1", // per-person fare; seat counts are not exposed by Google anyway
      currency: "USD",
      gl: "ng",
      hl: "en",
      show_hidden: "true",
      api_key: process.env.SERPAPI_KEY!,
    });
    const res = await fetch(`${ENDPOINT}?${qs}`, { signal });
    const data = await res.json();
    if (data.error) {
      // "Google Flights hasn't returned any results" is a normal empty answer
      if (/no results|hasn't returned any results/i.test(data.error)) return [];
      throw new Error(`SerpApi: ${data.error}`);
    }

    const rate = await ngnPerUsd();
    const googleUrl: string | null = data.search_metadata?.google_flights_url ?? null;
    const itineraries: SerpItinerary[] = [...(data.best_flights || []), ...(data.other_flights || [])];

    return itineraries
      // Keep flights Google lists without a fare: they are real, users book them with the airline.
      .filter((it) => it.flights.length === 1)
      .map((it) => {
        const s = it.flights[0];
        const flightNumber = s.flight_number.replace(/\s+/g, "");
        const iata = s.flight_number.split(" ")[0] || flightNumber.slice(0, 2);
        return {
          id: `serpapi-${flightNumber}-${s.departure_airport.time.replace(/\D/g, "")}`,
          flightNumber,
          airline: { iata, name: airlineName(s.airline), logo: s.airline_logo ?? null },
          origin: { code: s.departure_airport.id, name: s.departure_airport.name },
          destination: { code: s.arrival_airport.id, name: s.arrival_airport.name },
          departureTime: lagosIso(s.departure_airport.time),
          arrivalTime: lagosIso(s.arrival_airport.time),
          duration: s.duration,
          price: typeof it.price === "number" ? usdToNgn(it.price, rate) : null, // per person
          priceUsd: it.price ?? null,
          currency: "NGN",
          availableSeats: null,
          aircraft: s.airplane ?? null,
          source: "serpapi",
          bookable: false,
          bookingUrl: googleUrl,
        };
      });
  },
};
