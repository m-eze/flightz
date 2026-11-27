// src/app/api/flights/search-live/route.ts
// Live flight search across configured suppliers (FLIGHT_PROVIDERS), falling back
// to our own database. Supplier logic lives in src/lib/flight-providers/.

import { NextRequest, NextResponse } from "next/server";
import { searchFlights } from "@/lib/flight-providers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const from = searchParams.get("from")?.toUpperCase();
    const to = searchParams.get("to")?.toUpperCase();
    const depart = searchParams.get("depart");
    const pax = Math.max(1, parseInt(searchParams.get("pax") || "1", 10) || 1);

    if (!from || !to || !depart || !/^\d{4}-\d{2}-\d{2}$/.test(depart)) {
      return NextResponse.json(
        { error: "Origin, destination, and departure date (YYYY-MM-DD) required" },
        { status: 400 }
      );
    }

    const result = await searchFlights({ from, to, depart, pax });

    // Airlines present in the results (for the filter UI)
    const airlines = [
      ...new Map(result.flights.map((f) => [f.airline.iata, f.airline])).values(),
    ].sort((a, b) => a.name.localeCompare(b.name));

    return NextResponse.json({ ...result, airlines });
  } catch (error) {
    console.error("Search error:", error);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
