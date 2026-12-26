// Fares straight from airline booking websites, fetched at search time (cached like
// other live providers). Only airlines whose public booking engines answer plain
// HTTP requests (checked Dec 2026):
//   - Videcom VARS engines: United Nigeria (UN), Max Air (VM), Rano Air (R4).
//     Enugu Air (EE) uses Videcom too, but its fares are synced into our DB daily
//     (scripts/real-fares.mjs) so its flights stay bookable here.
//   - ValueJet (VK): its own JSON API (api.flyvaluejet.com).
// Air Peace, Arik, Ibom and Aero use Hitit Crane behind Cloudflare (403 to scripts),
// and Green Africa's site blocks scripts too; those get Google fares or a link.
import type { Cabin, FlightProvider, LiveFlight, SearchParams } from "./types";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

interface Site { iata: string; name: string; url: string }

const VIDECOM: (Site & { base: string })[] = [
  { iata: "UN", name: "United Nigeria Airlines", url: "https://flyunitednigeria.com/", base: "https://booking.flyunitednigeria.com/VARS/Public" },
  { iata: "VM", name: "Max Air", url: "https://maxair.com.ng/", base: "https://customer2.videcom.com/MaxAir/VARS/Public" },
  { iata: "R4", name: "Rano Air", url: "https://www.ranoair.com/", base: "https://customer3.videcom.com/RanoAir/VARS/Public" },
];
const VALUEJET: Site = { iata: "VK", name: "ValueJet", url: "https://www.flyvaluejet.com/" };

// "2026-12-14" + "07:00" (Lagos, UTC+1 all year) -> ISO UTC
const lagosIso = (date: string, hm: string) => new Date(`${date}T${hm}:00+01:00`).toISOString();
const addDay = (date: string) => new Date(Date.parse(date + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
// "UN0504" -> "UN504", "R42009" stays (the code is 2 chars)
const normNumber = (n: string) => n.slice(0, 2) + n.slice(2).replace(/^0+(?=\d)/, "");

function flight(site: Site, p: { number: string; from: string; to: string; dep: string; arr: string; price: number; seats?: number | null; cabin?: Cabin; aircraft?: string | null }): LiveFlight {
  return {
    id: `site-${p.number}-${p.dep.replace(/\D/g, "").slice(0, 12)}`,
    flightNumber: p.number,
    airline: { iata: site.iata, name: site.name, logo: null },
    origin: { code: p.from },
    destination: { code: p.to },
    departureTime: p.dep,
    arrivalTime: p.arr,
    duration: Math.round((Date.parse(p.arr) - Date.parse(p.dep)) / 60000),
    price: p.price,
    currency: "NGN",
    availableSeats: p.seats ?? null,
    ...(p.cabin && { cabin: p.cabin }),
    aircraft: p.aircraft ?? null,
    source: "airline-sites",
    bookable: false,
    bookingUrl: site.url,
    airlineUrl: site.url,
    fareSource: "airline",
    fareCheckedAt: new Date().toISOString(),
  };
}

/** The class a flight's headline fare belongs to: its cabin, and the seats left ("Only 3 seats left"; nothing is said above 9). */
export function videcomClass(row: string, price: number): { cabin?: Cabin; seats: number | null } {
  const panel = row.split(/(?=<div tabindex='0' class="panel )/).slice(1)
    .find((p) => !/^[^>]*\bdisabled\b/.test(p) && p.includes(`data-original-amount='${price}'`));
  const name = panel?.match(/data-classband="([^"]*)"/)?.[1] ?? "", seats = panel?.match(/Only (\d+) seats? left/i)?.[1];
  const cabin = /business/i.test(name) ? "Business" : /premium/i.test(name) ? "Premium economy" : undefined;
  return { ...(cabin && { cabin }), seats: seats ? Number(seats) : null };
}

async function videcom(site: (typeof VIDECOM)[number], { from, to, depart, pax }: SearchParams, signal: AbortSignal): Promise<LiveFlight[]> {
  const jar = new Map<string, string>();
  const headers = (extra: Record<string, string> = {}) => ({ "user-agent": UA, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), ...extra });
  const keep = (r: Response) => {
    for (const c of r.headers.getSetCookie?.() ?? []) { const kv = c.split(";")[0]; const i = kv.indexOf("="); jar.set(kv.slice(0, i), kv.slice(i + 1)); }
  };
  const page = await fetch(`${site.base}/CustomerPanels/requirementsBS.aspx`, { headers: headers(), signal });
  keep(page);
  const html = await page.text();
  const val = (n: string) => html.match(new RegExp(`name="${n}"[^>]*value="([^"]*)"`))?.[1];
  const sid = val("VarsSessionID"), rqtm = val("rqtm");
  if (!sid) throw new Error(`${site.iata}: no session`);
  // Skip airlines that don't fly from this airport (the origin list is in the page).
  const origins = html.match(/name="Origin"[\s\S]*?<\/select>/)?.[0];
  if (origins && !origins.includes(`value="${from}"`)) return [];

  const ws = async (method: string, body: unknown) => {
    const r = await fetch(`${site.base}/WebServices/AvailabilityWS.asmx/${method}?VarsSessionID=${sid}`, {
      method: "POST", signal, body: JSON.stringify(body),
      headers: headers({ "content-type": "application/json; charset=UTF-8", "x-requested-with": "XMLHttpRequest" }),
    });
    keep(r);
    const j = await r.json().catch(() => null);
    return j?.d?.Result === "OK" ? String(j.d.Data ?? "") : null;
  };
  const [y, m, d] = depart.split("-");
  const ok = await ws("GetFlightAvailability", {
    FormData: { x: 0, y: 0, rqtm, Origin: [from], VarsSessionID: sid, IsOpenReturn: false, Destination: [to], DepartureDate: [`${d}-${MON[+m - 1]}-${y}`],
      ReturnDate: null, Currency: "NGN", DisplayCurrency: "", Adults: String(pax), Children: "0", SmallChildren: 0, Seniors: 0, Students: 0, Infants: "0",
      Youths: 0, Teachers: 0, SeatedInfants: 0, EVoucher: "", recaptcha: "SHOW", SearchUser: "PUBLIC", SearchSource: "requirementsBS" },
    IsMMBChangeFlightMode: false, IsRefineSerach: false,
  });
  if (ok == null) return [];
  const day = await ws("ChangeDay", { ChangeDayRequest: { VarsSessionID: sid, Zone: "PUBLIC", NewDay: `${d} ${MON[+m - 1]} ${y}`, PanelIndex: 0, JustDayBar: false } });
  if (!day) return [];

  const out: LiveFlight[] = [];
  for (const row of day.split(/id="flt_row_\d+_\d+"/).slice(1)) {
    const times = [...row.matchAll(/class="time"\s*>(\d{2}:\d{2})</g)].map((x) => x[1]);
    const num = row.match(/class="flightnumber"\s*>\s*([A-Z0-9]+)\s*</)?.[1];
    const price = Number(row.match(/fare-price-small[^>]*data-original-amount='(\d+)'/)?.[1]);
    // Nonstop only (connections show "1 stop"/several legs), and only bookable fares.
    if (!num || times.length !== 2 || !price || !/Non-stop/i.test(row)) continue;
    const arrDate = times[1] < times[0] ? addDay(depart) : depart;
    out.push(flight(site, { number: normNumber(num), from, to, dep: lagosIso(depart, times[0]), arr: lagosIso(arrDate, times[1]), price, ...videcomClass(row, price) }));
  }
  return out;
}

interface VjCombination { number: string; from: string; to: string; departure: { date_time: string }; arrival: { date_time: string }; info?: { equipment?: string }; count?: number }
export interface VjJourney { combinations: VjCombination[]; amount: { total: number } }

async function valuejet({ from, to, depart }: SearchParams, signal: AbortSignal): Promise<LiveFlight[]> {
  const qs = new URLSearchParams({ from, to, on: depart, adult: "1", child: "0", infant: "0" });
  const r = await fetch(`https://api.flyvaluejet.com/ibe/flight/search?${qs}`, {
    signal, headers: { "user-agent": UA, origin: "https://www.flyvaluejet.com", referer: "https://www.flyvaluejet.com/" },
  });
  if (r.status === 400) return []; // route not flown by ValueJet
  if (!r.ok) throw new Error(`VK: HTTP ${r.status}`);
  return valuejetFlights((await r.json())?.data?._ ?? []);
}

/** One flight per number, with all its fare classes; sold-out ones come with a count of 0. */
export function valuejetFlights(journeys: VjJourney[]): LiveFlight[] {
  const byNumber = new Map<string, LiveFlight>();
  for (const j of journeys) {
    if (j.combinations.length !== 1 || !(j.amount?.total > 0)) continue;
    const c = j.combinations[0];
    const f = flight(VALUEJET, {
      number: `VK${c.number}`, from: c.from, to: c.to, dep: new Date(c.departure.date_time).toISOString(),
      arr: new Date(c.arrival.date_time).toISOString(), price: Math.round(j.amount.total), seats: c.count ?? null,
      aircraft: c.info?.equipment ? c.info.equipment.toUpperCase() : null,
    });
    const offers = [...(byNumber.get(f.flightNumber)?.offers ?? []), { price: f.price!, seats: f.availableSeats }];
    byNumber.set(f.flightNumber, { ...f, offers });
  }
  return [...byNumber.values()];
}

export const airlineSitesProvider: FlightProvider = {
  id: "airlines",
  name: "Airline websites",
  isConfigured: () => true,
  async search(params, signal) {
    const jobs = [...VIDECOM.map((s) => videcom(s, { ...params, pax: 1 }, signal)), valuejet(params, signal)];
    const settled = await Promise.allSettled(jobs);
    for (const s of settled) if (s.status === "rejected") console.warn("[airline-sites]", s.reason instanceof Error ? s.reason.message : s.reason);
    return settled.flatMap((s) => (s.status === "fulfilled" ? s.value : []));
  },
  async searchAirline(iata, params, signal) {
    const site = VIDECOM.find((s) => s.iata === iata);
    return site ? videcom(site, params, signal) : [];
  },
};
