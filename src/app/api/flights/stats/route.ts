import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const airlineId = searchParams.get("airlineId");
    const routeId = searchParams.get("routeId");
    const flightId = searchParams.get("flightId");
    const from = searchParams.get("from")?.toUpperCase();
    const to = searchParams.get("to")?.toUpperCase();

    // If flightId provided, get stats for that flight's airline+route
    if (flightId) {
      const flight = await prisma.flight.findUnique({
        where: { id: flightId },
        select: { airlineId: true, routeId: true },
      });
      if (flight) {
        const stats = await getBestStats(flight.airlineId, flight.routeId);
        return NextResponse.json({ stats: stats || null });
      }
      return NextResponse.json({ stats: null });
    }

    // If routeId + airlineId provided
    if (airlineId && routeId) {
      const stats = await prisma.flightStats.findUnique({
        where: {
          airlineId_routeId: { airlineId, routeId },
        },
      });
      return NextResponse.json({ stats: stats || null });
    }

    // If airlineId only, return airline-wide aggregate (no routeId)
    if (airlineId && !routeId) {
      const stats = await getBestStats(airlineId, null);
      return NextResponse.json({ stats: stats || null });
    }

    // If from/to codes provided, find route and return stats for all airlines on that route
    if (from && to) {
      const results = await getRouteStatsForAllAirlines(from, to);
      return NextResponse.json({ stats: results, type: "route-comparison" });
    }

    // Missing params
    return NextResponse.json(
      { error: "Provide flightId, or airlineId, or from+to codes" },
      { status: 400 }
    );
  } catch (error) {
    console.error("Stats error:", error);
    return NextResponse.json({ error: "Failed to fetch stats" }, { status: 500 });
  }
}

async function getBestStats(airlineId: string, routeId: string | null) {
  // Try specific route stats first
  if (routeId) {
    const routeStats = await prisma.flightStats.findUnique({
      where: { airlineId_routeId: { airlineId, routeId } },
    });
    if (routeStats) return routeStats;
  }

  // Fall back to airline-wide aggregate
  const allRouteStats = await prisma.flightStats.findMany({
    where: {
      airlineId,
      dataQuality: "seeded",
    },
  });

  const airlineWide = allRouteStats.find(s => s.routeId === null);
  if (airlineWide) return airlineWide;

  // If no airline-wide exists, try to compute from route-level
  const routeLevel = allRouteStats.filter(s => s.routeId !== null);
  if (routeLevel.length === 0) return null;

  const totalTracked = routeLevel.reduce((s, r) => s + r.totalTracked, 0);
  const totalDelayed = routeLevel.reduce((s, r) => s + r.totalDelayed, 0);

  return {
    ...routeLevel[0],
    id: "computed",
    routeId: null,
    onTimePercentage: Math.round((1 - totalDelayed / totalTracked) * 1000) / 10,
    totalTracked,
    totalDelayed,
    totalCancelled: routeLevel.reduce((s, r) => s + r.totalCancelled, 0),
    totalDiverted: routeLevel.reduce((s, r) => s + r.totalDiverted, 0),
    isComputed: true,
  };
}

async function getRouteStatsForAllAirlines(fromCode: string, toCode: string) {
  const airlines = await prisma.airline.findMany({
    include: {
      flights: {
        where: {
          origin: { code: fromCode },
          destination: { code: toCode },
        },
        select: { routeId: true },
        distinct: ["routeId"],
      },
    },
  });

  const results: Array<{
    airlineId: string;
    airlineName: string;
    airlineLogo: string | null;
    airlineIata: string | null;
    stats: any;
  }> = [];

  for (const airline of airlines) {
    if (airline.flights.length === 0) continue;

    const routeId = airline.flights[0].routeId;
    const stats = await getBestStats(airline.id, routeId);

    if (stats) {
      results.push({
        airlineId: airline.id,
        airlineName: airline.name,
        airlineLogo: airline.logo,
        airlineIata: airline.iata,
        stats,
      });
    }
  }

  // Sort by on-time percentage descending
  results.sort((a, b) => (b.stats?.onTimePercentage || 0) - (a.stats?.onTimePercentage || 0));

  return results;
}
