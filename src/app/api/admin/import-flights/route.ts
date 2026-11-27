// src/app/api/admin/import-flights/route.ts
// Bulk import flights from CSV/JSON data
// Admin can upload airline timetable data

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

interface ImportFlight {
  flightNumber: string;
  airlineName: string;
  originCode: string;
  destinationCode: string;
  departureTime: string; // ISO 8601
  arrivalTime: string;
  price: number;
  aircraft?: string;
  availableSeats?: number;
}

export async function POST(req: NextRequest) {
  try {
    // Verify admin
    const session = await auth();
    if ((session?.user as any)?.role !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, {status: 401});
    }

    const body = await req.json();
    const { flights, replaceExisting } = body as {
      flights: ImportFlight[];
      replaceExisting?: boolean;
    };

    if (!flights || !Array.isArray(flights) || flights.length === 0) {
      return NextResponse.json({ error: "No flights provided" }, {status: 400});
    }

    let imported = 0;
    let updated = 0;
    let errors: string[] = [];

    for (const flight of flights) {
      try {
        // Find or create airline
        let airline = await prisma.airline.findFirst({
          where: {
            OR: [
              { name: flight.airlineName },
              { iata: flight.airlineName },
            ],
          },
        });

        if (!airline) {
          airline = await prisma.airline.create({
            data: {
              name: flight.airlineName,
              iata: flight.airlineName,
              country: "Nigeria",
            },
          });
        }

        // Find airports
        const origin = await prisma.airport.findUnique({
          where: { code: flight.originCode.toUpperCase() },
        });
        const destination = await prisma.airport.findUnique({
          where: { code: flight.destinationCode.toUpperCase() },
        });

        if (!origin || !destination) {
          errors.push(`Unknown airport: ${flight.originCode} or${flight.destinationCode}`);
          continue;
        }

        // Find or create route
        let route = await prisma.route.findFirst({
          where: { originId: origin.id, destinationId: destination.id },
        });
        if (!route) {
          route = await prisma.route.create({
            data: {
              originId: origin.id,
              destinationId: destination.id,
              distance: 0, // Will be calculated
            },
          });
        }

        const depTime = new Date(flight.departureTime);
        const arrTime = new Date(flight.arrivalTime);
        const duration = Math.round(
          (arrTime.getTime() - depTime.getTime()) / 60000
        );

        // Upsert flight: a flight is identified by number + departure time
        // (the same flight number operates every day)
        const existing = await prisma.flight.findFirst({
          where: { flightNumber: flight.flightNumber, departureTime: depTime },
          select: { id: true },
        });

        if (existing && replaceExisting) {
          await prisma.flight.update({
            where: { id: existing.id },
            data: {
              airlineId: airline.id,
              routeId: route.id,
              originId: origin.id,
              destinationId: destination.id,
              departureTime: depTime,
              arrivalTime: arrTime,
              duration,
              price: flight.price,
              aircraft: flight.aircraft || null,
              availableSeats: flight.availableSeats || 120,
              status: "scheduled",
            },
          });
          updated++;
        } else if (!existing) {
          await prisma.flight.create({
            data: {
              flightNumber: flight.flightNumber,
              airlineId: airline.id,
              routeId: route.id,
              originId: origin.id,
              destinationId: destination.id,
              departureTime: depTime,
              arrivalTime: arrTime,
              duration,
              price: flight.price,
              availableSeats: flight.availableSeats || 120,
              aircraft: flight.aircraft || null,
              status: "scheduled",
            },
          });
          imported++;
        }
      } catch (err: any) {
        errors.push(`Failed to import ${flight.flightNumber}: ${err.message}`);
      }
    }

    return NextResponse.json({
      success: true,
      imported,
      updated,
      errors: errors.slice(0,20), // Limit error output
      totalErrors: errors.length,
    });
  } catch (error: any) {
    console.error("Import error:", error);
    return NextResponse.json({ error: "Import failed" }, { status: 500});
  }
}

// GET: download current flight data as CSV template
export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if ((session?.user as any)?.role !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, {status: 401});
    }

    const flights = await prisma.flight.findMany({
      include: {
        airline: { select: { name: true, iata: true } },
        origin: { select: { code: true } },
        destination: { select: { code: true } },
      },
      orderBy: { departureTime: "asc" },
      take: 1000,
    });

    // Generate CSV
    const headers = [
      "flightNumber",
      "airlineName",
      "originCode",
      "destinationCode",
      "departureTime",
      "arrivalTime",
      "price",
      "aircraft",
      "availableSeats",
    ];

    const rows = flights.map((f) => [
      f.flightNumber,
      f.airline.name,
      f.origin.code,
      f.destination.code,
      f.departureTime.toISOString(),
      f.arrivalTime.toISOString(),
      f.price,
      f.aircraft || "",
      f.availableSeats,
    ]);

    const csv = [
      headers.join(","),
      ...rows.map((r) => r.map((v) => `"${v}"`).join(",")),
    ].join("\n");

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": 'attachment; filename="flights-export.csv"',
      },
    });
  } catch (error: any) {
    console.error("Export error:", error);
    return NextResponse.json({ error: "Export failed" }, { status: 500});
  }
}
