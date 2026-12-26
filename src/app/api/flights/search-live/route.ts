// src/app/api/flights/search-live/route.ts
// Live flight search across configured suppliers (FLIGHT_PROVIDERS), falling back
// to our own database. Supplier logic lives in src/lib/flight-providers/.
// Query: from, to, depart (YYYY-MM-DD), pax, sort (price|duration|departure), airline (Airline.id)
// stream=1 answers with one JSON object per line: the flights found so far each time a source answers
// ("partial": true), then the full answer.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { searchFlights, byPrice, type LiveFlight, type SearchResult } from "@/lib/flight-providers";
import { airlineLink } from "@/lib/airline-sites";

export const dynamic = "force-dynamic";

/** Attach our Airline.id (for the airline filter) by IATA code or name. */
async function linkAirlines(flights: LiveFlight[]) {
  if (flights.every((f) => f.airline.id)) return;
  const ours = await prisma.airline.findMany({ select: { id: true, name: true, iata: true, logo: true } });
  const byIata = new Map(ours.filter((a) => a.iata).map((a) => [a.iata!.toUpperCase(), a]));
  const byName = new Map(ours.map((a) => [a.name.toLowerCase(), a]));
  for (const f of flights) {
    if (f.airline.id) continue;
    // Name first: Google's codes can differ from ours (e.g. United Nigeria "UN" vs "U5")
    const a = byName.get(f.airline.name.toLowerCase()) ?? byIata.get(f.airline.iata.toUpperCase());
    if (a) f.airline = { ...f.airline, id: a.id, name: a.name, logo: a.logo ?? f.airline.logo }; // our curated logo beats Google's (often a generic placeholder)
  }
}

const SORTS: Record<string, (a: LiveFlight, b: LiveFlight) => number> = {
  price: byPrice,
  duration: (a, b) => a.duration - b.duration || byPrice(a, b),
  departure: (a, b) => a.departureTime.localeCompare(b.departureTime),
};

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const from = searchParams.get("from")?.toUpperCase();
    const to = searchParams.get("to")?.toUpperCase();
    const depart = searchParams.get("depart");
    const pax = Math.min(9, Math.max(1, parseInt(searchParams.get("pax") || "1", 10) || 1)); // as in lib/trip.ts
    const sort = searchParams.get("sort") || "price";
    const airlineFilter = searchParams.get("airline") || "";

    if (!from || !to || !depart || !/^\d{4}-\d{2}-\d{2}$/.test(depart)) {
      return NextResponse.json(
        { error: "Origin, destination, and departure date (YYYY-MM-DD) required" },
        { status: 400 }
      );
    }

    const finish = async (result: SearchResult) => {
      await linkAirlines(result.flights);
      for (const f of result.flights) {
        const link = airlineLink(f.airline, { from, to, date: depart, pax });
        f.airlineUrl = link?.url ?? null;
        f.airlineOpens = link?.opens;
      }

      // Airlines present in the results, before filtering (so the filter keeps its options)
      const airlines = [
        ...new Map(result.flights.map((f) => [f.airline.id ?? f.airline.name, f.airline])).values(),
      ].sort((a, b) => a.name.localeCompare(b.name));

      const flights = result.flights
        .filter((f) => !airlineFilter || f.airline.id === airlineFilter)
        .sort(SORTS[sort] ?? SORTS.price);

      return { ...result, flights, total: flights.length, airlines };
    };

    const visitor = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || undefined;
    if (searchParams.get("stream") !== "1") {
      return NextResponse.json(await finish(await searchFlights({ from, to, depart, pax }, visitor)));
    }

    const lines = new ReadableStream<Uint8Array>({
      async start(out) {
        const send = (o: object) => { try { out.enqueue(new TextEncoder().encode(JSON.stringify(o) + "\n")); } catch { /* the visitor left */ } };
        let sent = Promise.resolve();
        try {
          const result = await searchFlights({ from, to, depart, pax }, visitor, (early) => {
            sent = sent.then(() => finish(early)).then((r) => send({ ...r, partial: true })).catch((e) => console.warn("Early results", e));
          });
          const full = await finish(result);
          await sent; // the early lines must never follow the full answer
          send(full);
        } catch (error) {
          console.error("Search error:", error);
          send({ error: "Search failed" });
        }
        try { out.close(); } catch { /* already closed */ }
      },
    });
    return new Response(lines, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" } });
  } catch (error) {
    console.error("Search error:", error);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
