// Decides whether a visitor's search may use one of our paid Google (SerpApi) searches.
// Free plan: 250 a month. The daily updater uses about 155, which leaves about 95 for visitors.
// When the answer is no, the search still runs on the airlines' sites and our stored flights.
import { AIRPORTS } from "@/lib/nigeria";
import { prisma } from "@/lib/prisma";
import { addDays, lagosToday } from "@/lib/trip";
import type { SearchParams } from "./types";

export const PER_DAY = 10; // all visitors together
export const PER_31_DAYS = 90; // all visitors together
export const PER_VISITOR_HOUR = 6;
const PAUSE_MIN = 10; // after Google fails on a route and day
const MAX_DAYS_AHEAD = 330; // Google lists flights about 11 months ahead

const pauseKey = (p: SearchParams) => `pause:serpapi:${p.from}-${p.to}:${p.depart}`;

// Kept in this server's memory only, never stored. The totals below are the hard limit.
const visits = new Map<string, number[]>();

function visitorHasRoom(visitor: string): boolean {
  const since = Date.now() - 3600e3;
  for (const [k, times] of visits) if (times[times.length - 1] <= since) visits.delete(k);
  const recent = (visits.get(visitor) ?? []).filter((t) => t > since);
  if (recent.length >= PER_VISITOR_HOUR) return false;
  visits.set(visitor, [...recent, Date.now()]);
  return true;
}

/** Returns why Google can't be asked, or null after counting one search. If we can't count, we don't search. */
export async function takeGoogleSearch(p: SearchParams, visitor: string): Promise<string | null> {
  const today = lagosToday();
  if (!Object.hasOwn(AIRPORTS, p.from) || !Object.hasOwn(AIRPORTS, p.to) || p.from === p.to) return "route not covered";
  if (p.depart < today || p.depart > addDays(today, MAX_DAYS_AHEAD)) return "date not covered";
  try {
    if (await prisma.liveSearchCache.count({ where: { key: pauseKey(p), expiresAt: { gt: new Date() } } })) return "paused after a failure";
    if (!visitorHasRoom(visitor)) return "visitor limit reached";
    // One statement checks both totals and counts the search, so simultaneous visitors can't pass the daily total.
    const taken = await prisma.$executeRaw`insert into "DailyCount" (day, kind, route, site, n)
      select ${today}, 'google_search', '', '', 1
      where (select coalesce(sum(n), 0) from "DailyCount" where kind = 'google_search' and day > ${addDays(today, -31)}) < ${PER_31_DAYS}
      on conflict (day, kind, route, site) do update set n = "DailyCount".n + 1 where "DailyCount".n < ${PER_DAY}`;
    return taken ? null : "site limit reached";
  } catch (e) {
    console.warn("[google-budget]", e instanceof Error ? e.message : e);
    return "limit check failed";
  }
}

/** Google failed or timed out: leave this route and day alone for a while. */
export async function pauseGoogle(p: SearchParams) {
  const expiresAt = new Date(Date.now() + PAUSE_MIN * 60_000);
  try {
    await prisma.liveSearchCache.upsert({ where: { key: pauseKey(p) }, create: { key: pauseKey(p), payload: [], expiresAt }, update: { expiresAt } });
  } catch (e) {
    console.warn("[google-budget] pause not saved", e instanceof Error ? e.message : e);
  }
}
