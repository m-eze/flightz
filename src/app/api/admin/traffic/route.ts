import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { siteKey } from "@/lib/airline-sites";
import { prisma } from "@/lib/prisma";
import { addDays, lagosToday } from "@/lib/trip";

export const dynamic = "force-dynamic";

/** Search and click totals for the last ?days= days (today included). */
export async function GET(req: NextRequest) {
  const session = await auth();
  if ((session?.user as { role?: string } | undefined)?.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }
  const days = Math.min(365, Math.max(1, Number(req.nextUrl.searchParams.get("days")) || 30));
  try {
    const since = addDays(lagosToday(), 1 - days);
    const [rows, first, airlines] = await Promise.all([
      prisma.dailyCount.groupBy({ by: ["kind", "route", "site"], where: { day: { gte: since }, kind: { in: ["search", "click"] } }, _sum: { n: true } }),
      prisma.dailyCount.findFirst({ where: { kind: { in: ["search", "click"] } }, orderBy: { day: "asc" }, select: { day: true } }),
      prisma.airline.findMany({ select: { name: true, iata: true, logo: true } }),
    ]);
    const bySite = new Map(airlines.map((a) => [siteKey(a), a]));
    const sites = new Map<string, number>(), routes = new Map<string, { searches: number; clicks: number }>();
    let searches = 0, toAirlines = 0, toGoogle = 0;
    for (const r of rows) {
      const n = r._sum.n ?? 0, route = routes.get(r.route) ?? { searches: 0, clicks: 0 };
      routes.set(r.route, route);
      if (r.kind === "search") { searches += n; route.searches += n; continue; }
      route.clicks += n;
      sites.set(r.site, (sites.get(r.site) ?? 0) + n);
      if (r.site === "google") toGoogle += n; else toAirlines += n;
    }
    return NextResponse.json({
      since: first && first.day > since ? first.day : since, started: !!first, searches, toAirlines, toGoogle,
      sites: [...sites].map(([site, clicks]) => ({ site, clicks, name: site === "google" ? "Google Flights" : bySite.get(site)?.name ?? site, logo: bySite.get(site)?.logo ?? null })).sort((a, b) => b.clicks - a.clicks),
      routes: [...routes].map(([route, v]) => ({ route, ...v })).sort((a, b) => b.searches - a.searches || b.clicks - a.clicks).slice(0, 20),
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
