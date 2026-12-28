// Every upcoming flight we already know about, by route. Reads only what's stored: never asks Google or an airline.
import { dedupe, forParty, type LiveFlight } from "./flight-providers";
import { storedFlight, storedInclude } from "./flight-providers/database";
import { linkAirlines } from "./our-airlines";
import { prisma } from "./prisma";
import { lagosToday } from "./trip";

/** Keyed "LOS-ABV". Joins the daily updater's flights with those seen by visitors' searches in the last 7 days. */
export async function storedRoutes(only?: { from: string; to: string }): Promise<Map<string, LiveFlight[]>> {
  const now = new Date(), today = lagosToday(), route = only ? `${only.from}-${only.to}:` : "";
  const [rows, seen] = await Promise.all([
    prisma.flight.findMany({
      where: { departureTime: { gte: now }, status: "scheduled", availableSeats: { gte: 1 }, ...(only && { origin: { code: only.from }, destination: { code: only.to } }) },
      include: storedInclude,
    }),
    prisma.liveSearchCache.findMany({
      where: { OR: [{ key: { startsWith: `serpapi:${route}` } }, { key: { startsWith: `airlines:${route}` } }], createdAt: { gte: new Date(now.getTime() - 7 * 864e5) } },
      select: { key: true, payload: true },
    }),
  ]);
  const routes = new Map<string, LiveFlight[]>();
  const add = (key: string, fs: LiveFlight[]) => { const list = routes.get(key); if (list) list.push(...fs); else routes.set(key, fs); };
  for (const r of rows) add(`${r.origin.code}-${r.destination.code}`, [storedFlight(r)]);
  for (const c of seen) {
    const [, key, date] = c.key.split(":");
    if (date < today || !Array.isArray(c.payload)) continue;
    add(key, forParty(c.payload as unknown as LiveFlight[], 1).filter((f) => Date.parse(f.departureTime) >= now.getTime()));
  }
  for (const [key, list] of routes) { if (list.length) routes.set(key, dedupe(list)); else routes.delete(key); }
  // Sources use different codes and names for some airlines (Rano Air is RN or R4), so match them to ours.
  await linkAirlines([...routes.values()].flat());
  return routes;
}
