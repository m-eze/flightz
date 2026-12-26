// Airline deals: which ones are running, which flights they fit, and checking what an admin types.
import { siteKey } from "./airline-sites";
import { AIRPORTS, cityName } from "./nigeria";
import { dayLabel, isDate } from "./trip";

export interface DealTerms {
  title: string; code: string | null; conditions: string; url: string;
  routes: string[]; bookFrom: string; bookTo: string; flyFrom: string | null; flyTo: string | null;
}
export interface Deal extends DealTerms { id: string; airline: { name: string; iata: string | null; logo: string | null } }

export type DealState = "Draft" | "Scheduled" | "Live" | "Ended";
export const dealState = (d: Pick<DealTerms, "bookFrom" | "bookTo" | "flyTo"> & { published: boolean }, today: string): DealState =>
  today > d.bookTo || (d.flyTo && today > d.flyTo) ? "Ended" : !d.published ? "Draft" : today < d.bookFrom ? "Scheduled" : "Live";

/** Can this deal be booked today? Lists can be up to an hour old, so check again when showing them. */
export const dealOpen = (d: DealTerms, today: string) => dealState({ ...d, published: true }, today) === "Live";

/** Deals that cover a flight. `date` is its Lagos departure date. */
export function dealsFor(deals: Deal[], f: { airline: { name: string; iata: string | null }; from: string; to: string; date: string }, today: string): Deal[] {
  const site = siteKey(f.airline);
  return deals.filter((d) =>
    site !== null && siteKey(d.airline) === site && dealOpen(d, today)
    && (!d.routes.length || d.routes.includes(`${f.from}-${f.to}`))
    && (!d.flyFrom || f.date >= d.flyFrom) && (!d.flyTo || f.date <= d.flyTo));
}

const day = (iso: string) => dayLabel(iso, { day: "numeric", month: "short", year: "numeric" });
export const travelDates = (d: Pick<DealTerms, "flyFrom" | "flyTo">) =>
  d.flyFrom && d.flyTo ? `${day(d.flyFrom)} to ${day(d.flyTo)}` : d.flyFrom ? `From ${day(d.flyFrom)}` : d.flyTo ? `Until ${day(d.flyTo)}` : "Any date";
export const bookBy = (d: Pick<DealTerms, "bookTo">) => day(d.bookTo);

/** Routes in words, with both directions of a pair joined: "Lagos and Abuja, both ways". */
export function routeNames(routes: string[]): string[] {
  const out: string[] = [];
  for (const r of routes) {
    const [a, b] = r.split("-"), back = `${b}-${a}`;
    if (!routes.includes(back)) out.push(`${cityName(a)} to ${cityName(b)}`);
    else if (routes.indexOf(r) < routes.indexOf(back)) out.push(`${cityName(a)} and ${cityName(b)}, both ways`);
  }
  return out;
}

/** Checks a deal typed in admin. Returns the cleaned deal, or a sentence saying what to fix. */
export function parseDeal(b: unknown): { deal: DealTerms & { airlineId: string; published: boolean } } | { error: string } {
  if (!b || typeof b !== "object") return { error: "Nothing was sent." };
  const raw = b as Record<string, unknown>, text = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string).trim() : "");
  const airlineId = text("airlineId"), title = text("title"), code = text("code").toUpperCase(), conditions = text("conditions"), url = text("url");
  const bookFrom = text("bookFrom"), bookTo = text("bookTo"), flyFrom = text("flyFrom"), flyTo = text("flyTo");
  if (!airlineId) return { error: "Choose an airline." };
  if (!title || title.length > 60) return { error: "Write the offer in 60 characters or fewer." };
  if (code && !/^[A-Z0-9_-]{2,20}$/.test(code)) return { error: "A promo code is 2 to 20 letters, numbers or dashes, with no spaces." };
  if (!conditions || conditions.length > 300) return { error: "Write the conditions in 300 characters or fewer." };
  if (url.length > 500 || !/^https:\/\/[^\s/]+\.[^\s]+$/i.test(url) || !URL.canParse(url)) return { error: "Add the full link to the airline's announcement, starting with https://" };
  if (!isDate(bookFrom) || !isDate(bookTo)) return { error: "Add the first and last day to book." };
  if (bookTo < bookFrom) return { error: "The last day to book is before the first." };
  if ((flyFrom && !isDate(flyFrom)) || (flyTo && !isDate(flyTo))) return { error: "Check the travel dates." };
  if (flyFrom && flyTo && flyTo < flyFrom) return { error: "The last travel day is before the first." };
  if (flyTo && flyTo < bookFrom) return { error: "Travel ends before booking opens." };
  const routes = Array.isArray(raw.routes) ? [...new Set(raw.routes.map(String))] : [];
  const known = (r: string) => { const [a, z, more] = r.split("-"); return more === undefined && a !== z && Object.hasOwn(AIRPORTS, a) && Object.hasOwn(AIRPORTS, z ?? ""); };
  if (routes.length > 100 || !routes.every(known)) return { error: "One of the routes isn't one we cover." };
  return { deal: { airlineId, title, code: code || null, conditions, url, routes, bookFrom, bookTo, flyFrom: flyFrom || null, flyTo: flyTo || null, published: raw.published === true } };
}
