// Our own Neon database (filled daily by scripts/nflightz-updater.mjs).
// Always available; used as the fallback when no live provider returns results.
import { prisma } from "@/lib/prisma";
import type { FlightProvider, LiveFlight, SearchParams } from "./types";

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
      orderBy: { price: "asc" },
      take: 50,
      include: {
        airline: { select: { id: true, name: true, iata: true, logo: true } },
        origin: { select: { code: true, name: true, city: true } },
        destination: { select: { code: true, name: true, city: true } },
      },
    });

    return rows.map((f) => ({
      id: f.id,
      flightNumber: f.flightNumber,
      airline: { id: f.airline.id, iata: f.airline.iata ?? f.flightNumber.slice(0, 2), name: f.airline.name, logo: f.airline.logo ?? null },
      origin: f.origin,
      destination: f.destination,
      departureTime: f.departureTime.toISOString(),
      arrivalTime: f.arrivalTime.toISOString(),
      duration: f.duration,
      price: Math.round(f.price),
      currency: f.currency,
      availableSeats: f.availableSeats,
      aircraft: f.aircraft ?? null,
      source: "database",
      bookable: true, // bookable through our own /flights/[id]/book flow
    }));
  },
};
