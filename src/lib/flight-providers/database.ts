// Our own Neon database (filled daily by scripts/nflightz-updater.mjs).
// Always available; used as the fallback when no live provider returns results.
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ON_SITE_BOOKING } from "@/lib/booking";
import type { FlightProvider, LiveFlight, SearchParams } from "./types";

/** We sell only at the airline's own fare. Google fares are shown with a link, never sold. */
export const isSellable = (f: { priceSource: string | null }) => f.priceSource === "airline";
/** Real flights stored from Google Flights by scripts/google-flights.mjs. */
export const isGoogleRow = (id: string) => id.startsWith("gf_");

export const storedInclude = {
  airline: { select: { id: true, name: true, iata: true, logo: true } },
  origin: { select: { code: true, name: true, city: true } },
  destination: { select: { code: true, name: true, city: true } },
} satisfies Prisma.FlightInclude;

/** One stored flight, in the shape every flight source uses. */
export const storedFlight = (f: Prisma.FlightGetPayload<{ include: typeof storedInclude }>): LiveFlight => ({
  id: f.id,
  flightNumber: f.flightNumber,
  airline: { id: f.airline.id, iata: f.airline.iata ?? f.flightNumber.slice(0, 2), name: f.airline.name, logo: f.airline.logo ?? null },
  origin: f.origin,
  destination: f.destination,
  departureTime: f.departureTime.toISOString(),
  arrivalTime: f.arrivalTime.toISOString(),
  duration: f.duration,
  // Only real fares are shown: from the airline's website or Google Flights (see
  // scripts/real-fares.mjs). Schedule-only flights get no price and can't be booked here.
  price: f.priceSource ? Math.round(f.price) : null,
  fareSource: (f.priceSource as "airline" | "google" | null) ?? null,
  fareCheckedAt: f.priceCheckedAt?.toISOString() ?? null,
  currency: f.currency,
  availableSeats: isGoogleRow(f.id) ? null : f.availableSeats, // Google doesn't tell us seats
  aircraft: f.aircraft ?? null,
  source: "database",
  bookable: ON_SITE_BOOKING && isSellable(f), // our own /flights/[id]/book flow
});

export const databaseProvider: FlightProvider = {
  id: "database",
  name: "NFlightz database",
  isConfigured: () => true,
  async search({ from, to, depart, pax }: SearchParams): Promise<LiveFlight[]> {
    const departDate = new Date(depart);
    const nextDay = new Date(departDate);
    nextDay.setDate(nextDay.getDate() + 1);

    const rows = await prisma.flight.findMany({
      where: {
        origin: { code: from },
        destination: { code: to },
        departureTime: { gte: departDate, lt: nextDay },
        availableSeats: { gte: pax },
        status: "scheduled",
      },
      orderBy: { departureTime: "asc" },
      take: 50,
      include: storedInclude,
    });

    return rows.map(storedFlight);
  },
};
