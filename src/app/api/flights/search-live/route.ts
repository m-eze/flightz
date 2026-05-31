// src/app/api/flights/search-live/route.ts
// Live flight search via Amadeus API with DB fallback

import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import {
  searchFlightOffers,
  amadeusOfferToFlight,
  parseDuration,
} from "@/lib/amadeus";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const from = searchParams.get("from")?.toUpperCase();
    const to = searchParams.get("to")?.toUpperCase();
    const depart = searchParams.get("depart");
    const pax = parseInt(searchParams.get("pax") || "1");

    if (!from || !to || !depart) {
      return NextResponse.json(
        { error: "Origin, destination, and departure date required" },
        { status: 400 }
      );
    }

    // Try Amadeus first if credentials are configured
    const amadeusKey = process.env.AMADEUS_API_KEY;
    const amadeusSecret = process.env.AMADEUS_API_SECRET;

    if (amadeusKey && amadeusSecret) {
      try {
        const amadeusResult = await searchFlightOffers({
          originLocationCode: from,
          destinationLocationCode: to,
          departureDate: depart,
          adults: pax,
          max: 25,
          currencyCode: "NGN",
        });

        if (amadeusResult.data && amadeusResult.data.length > 0) {
          const carriers = amadeusResult.dictionaries?.carriers || {};
          const flights = amadeusResult.data
            .map((offer) => amadeusOfferToFlight(offer, carriers))
            .filter(Boolean);

          return NextResponse.json({
            flights,
            airlines: Object.entries(carriers).map(([code, name]) => ({
              code,
              name,
            })),
            total: flights.length,
            source: "amadeus",
          });
        }
      } catch (amadeusError) {
        console.warn("Amadeus search failed, falling back to DB:", amadeusError);
      }
    }

    // Fallback: search our seeded database
    const departDate = new Date(depart);
    const nextDay = new Date(departDate);
    nextDay.setDate(nextDay.getDate() + 1);

    const dbFlights = await prisma.flight.findMany({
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

    const airlines = await prisma.airline.findMany({
      select: { id: true, name: true, iata: true, logo: true },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({
      flights: dbFlights,
      airlines,
      total: dbFlights.length,
      source: "database",
    });
  } catch (error) {
    console.error("Search error:", error);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
