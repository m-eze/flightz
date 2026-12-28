import type { LiveFlight } from "@/lib/flight-providers";
import { prisma } from "@/lib/prisma";

/** Attach our Airline.id (for the airline filter) by IATA code or name. */
export async function linkAirlines(flights: LiveFlight[]) {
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
