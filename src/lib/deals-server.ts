import { prisma } from "./prisma";
import type { Deal } from "./deals";
import { lagosToday } from "./trip";

/** Published deals that can be booked today, ending soonest first. Never throws: deals are an extra. */
export async function liveDeals(): Promise<Deal[]> {
  const today = lagosToday();
  try {
    return await prisma.deal.findMany({
      where: { published: true, bookFrom: { lte: today }, bookTo: { gte: today }, OR: [{ flyTo: null }, { flyTo: { gte: today } }] },
      orderBy: [{ bookTo: "asc" }, { createdAt: "asc" }],
      select: {
        id: true, title: true, code: true, conditions: true, url: true, routes: true, bookFrom: true, bookTo: true, flyFrom: true, flyTo: true,
        airline: { select: { name: true, iata: true, logo: true } },
      },
    });
  } catch (e) {
    console.error("deals", e instanceof Error ? e.message : e);
    return [];
  }
}
