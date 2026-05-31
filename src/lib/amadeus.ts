// src/lib/amadeus.ts
// Amadeus Flight Offers Search API integration
// Docs: https://developers.amadeus.com/self-service/category/flights/api-doc/flight-offers-search

const AMADEUS_BASE_URL = "https://test.api.amadeus.com"; // sandbox
const TOKEN_URL = `${AMADEUS_BASE_URL}/v1/security/oauth2/token`;
const FLIGHT_OFFERS_URL = `${AMADEUS_BASE_URL}/v2/shopping/flight-offers`;

let cachedToken: { accessToken: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt) {
    return cachedToken.accessToken;
  }

  const apiKey = process.env.AMADEUS_API_KEY;
  const apiSecret = process.env.AMADEUS_API_SECRET;

  if (!apiKey || !apiSecret) {
    throw new Error("Amadeus API credentials not configured");
  }

  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: apiKey,
    client_secret: apiSecret,
  });

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Amadeus auth failed: ${res.status} ${err}`);
  }

  const data = await res.json();
  cachedToken = {
    accessToken: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000, // refresh 1min early
  };

  return cachedToken.accessToken;
}

export interface AmadeusFlightOffer {
  id: string;
  source: string;
  instantTicketingRequired: boolean;
  nonHomogeneous: boolean;
  oneWay: boolean;
  lastTicketingDate: string;
  numberOfBookableSeats: number;
  itineraries: {
    duration: string; // e.g. "PT1H30M"
    segments: {
      departure: {
        iataCode: string;
        terminal?: string;
        at: string; // ISO datetime
      };
      arrival: {
        iataCode: string;
        terminal?: string;
        at: string;
      };
      carrierCode: string;
      number: string;
      aircraft?: { code: string };
      duration: string;
      id: string;
      numberOfStops: number;
      blacklistedInEU: boolean;
    }[];
  }[];
  price: {
    currency: string;
    total: string;
    base: string;
    fees?: { amount: string; type: string }[];
    grandTotal?: string;
  };
  pricingOptions: {
    fareType: string[];
    includedCheckedBagsOnly: boolean;
  };
  validatingAirlineCodes: string[];
  travelerPricings: {
    travelerId: string;
    fareOption: string;
    travelerType: string;
    price: {
      currency: string;
      total: string;
      base: string;
    };
    fareDetailsBySegment: {
      segmentId: string;
      cabin: string;
      fareBasis: string;
      brandedFare?: string;
      class: string;
      includedCheckedBags?: { quantity: number };
    }[];
  }[];
}

export interface AmadeusSearchParams {
  originLocationCode: string; // IATA code e.g. "LOS"
  destinationLocationCode: string; // IATA code e.g. "ABV"
  departureDate: string; // YYYY-MM-DD
  returnDate?: string; // YYYY-MM-DD for round-trip
  adults?: number;
  children?: number;
  infants?: number;
  travelClass?: "ECONOMY" | "PREMIUM_ECONOMY" | "BUSINESS" | "FIRST";
  max?: number; // max results, default 10
  nonStop?: boolean;
  currencyCode?: string; // e.g. "NGN"
}

export interface AmadeusSearchResult {
  data: AmadeusFlightOffer[];
  dictionaries?: {
    carriers?: Record<string, string>;
    currencies?: Record<string, string>;
    aircraft?: Record<string, string>;
    locations?: Record<string, { cityCode: string; countryCode: string }>;
  };
  meta?: {
    count: number;
    links?: { self: string };
  };
}

export async function searchFlightOffers(
  params: AmadeusSearchParams
): Promise<AmadeusSearchResult> {
  const token = await getAccessToken();

  const searchParams = new URLSearchParams({
    originLocationCode: params.originLocationCode,
    destinationLocationCode: params.destinationLocationCode,
    departureDate: params.departureDate,
    adults: String(params.adults ?? 1),
    max: String(params.max ?? 10),
    nonStop: String(params.nonStop ?? false),
    currencyCode: params.currencyCode ?? "NGN",
  });

  if (params.returnDate) {
    searchParams.set("returnDate", params.returnDate);
  }
  if (params.children) {
    searchParams.set("children", String(params.children));
  }
  if (params.infants) {
    searchParams.set("infants", String(params.infants));
  }
  if (params.travelClass) {
    searchParams.set("travelClass", params.travelClass);
  }

  const url = `${FLIGHT_OFFERS_URL}?${searchParams.toString()}`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Amadeus search failed: ${res.status} ${err}`);
  }

  return res.json();
}

// Convert ISO 8601 duration like "PT1H30M" to minutes
export function parseDuration(isoDuration: string): number {
  const match = isoDuration.match(/PT(?:(\d+)H)?(?:(\d+)M)?/);
  if (!match) return 0;
  const hours = parseInt(match[1] || "0", 10);
  const minutes = parseInt(match[2] || "0", 10);
  return hours * 60 + minutes;
}

// Convert Amadeus offer to our internal flight format
export function amadeusOfferToFlight(
  offer: AmadeusFlightOffer,
  carriers: Record<string, string> = {}
) {
  const segment = offer.itineraries[0]?.segments[0];
  if (!segment) return null;

  const arrivalSegment =
    offer.itineraries[0].segments[
      offer.itineraries[0].segments.length - 1
    ];

  return {
    id: offer.id,
    flightNumber: `${segment.carrierCode}${segment.number}`,
    airline: {
      name: carriers[segment.carrierCode] || segment.carrierCode,
      iata: segment.carrierCode,
      logo: null,
    },
    origin: {
      code: segment.departure.iataCode,
      city: "", // filled by caller
    },
    destination: {
      code: arrivalSegment.arrival.iataCode,
      city: "",
    },
    departureTime: segment.departure.at,
    arrivalTime: arrivalSegment.arrival.at,
    duration: parseDuration(offer.itineraries[0].duration),
    price: parseFloat(offer.price.total),
    currency: offer.price.currency,
    availableSeats: offer.numberOfBookableSeats,
    aircraft: segment.aircraft?.code || null,
    source: "amadeus" as const,
  };
}
