// Adds one to today's total for a route search or a click through to an airline.
// Stores totals only: no user, IP address, device or travel date.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { siteKey } from "@/lib/airline-sites";
import { AIRPORTS } from "@/lib/nigeria";
import { prisma } from "@/lib/prisma";
import { lagosToday } from "@/lib/trip";

const BOT = /bot|crawl|spider|slurp|headless|preview/i;
const skip = () => new NextResponse(null, { status: 204 });

export async function POST(req: NextRequest) {
  // Only our own pages count, and not search-engine robots.
  if (req.headers.get("origin")?.split("://")[1] !== req.headers.get("host") || BOT.test(req.headers.get("user-agent") ?? "")) return skip();

  const e = await req.json().catch(() => null);
  const known = (c: unknown): c is string => typeof c === "string" && Object.hasOwn(AIRPORTS, c);
  if (!e || !known(e.from) || !known(e.to) || e.from === e.to || (e.kind !== "search" && e.kind !== "click")) {
    return NextResponse.json({ error: "Not a search or a click" }, { status: 400 });
  }
  let site = "";
  if (e.kind === "click") {
    const key = e.airline === null ? "google" : typeof e.airline?.name === "string" ? siteKey({ name: e.airline.name, iata: typeof e.airline.iata === "string" ? e.airline.iata : null }) : null;
    if (!key) return NextResponse.json({ error: "Unknown airline" }, { status: 400 });
    site = key;
  }

  try {
    const session = await auth();
    if ((session?.user as { role?: string } | undefined)?.role === "admin") return skip(); // our own testing isn't traffic
    const at = { day: lagosToday(), kind: e.kind as string, route: `${e.from}-${e.to}`, site };
    // One statement, so two visitors at the same moment are both counted.
    await prisma.$executeRaw`insert into "DailyCount" (day, kind, route, site, n) values (${at.day}, ${at.kind}, ${at.route}, ${at.site}, 1)
      on conflict (day, kind, route, site) do update set n = "DailyCount".n + 1`;
  } catch (err) {
    console.error("count", err instanceof Error ? err.message : err);
  }
  return skip();
}
