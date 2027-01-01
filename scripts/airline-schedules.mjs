// Real schedules + fares from airlines' own booking websites, stored in the Flight table so
// search has coverage beyond Enugu Air and the sparse Google Flights. Free (no SerpApi budget).
//
// Sources (checked Dec 2026, plain HTTP — same as src/lib/flight-providers/airline-sites.ts):
//   - Videcom VARS engines: United Nigeria (UN->U5), Max Air (VM), Rano Air (R4->RN).
//   - ValueJet (VK): its own JSON API (api.flyvaluejet.com); a 400 means "route not flown".
// Air Peace, Arik, Ibom and Aero sit behind Cloudflare (403 to scripts) and are not covered here.
//
// Only real fares are stored (priceSource='airline', priceCheckedAt set); schedule-only rows have no
// fare and the site shows "check the airline's price", so they don't help a price search anyway.
// Idempotent: a deterministic id per flight instance, upsert updates the fare on re-runs.
//
// Usage: node scripts/airline-schedules.mjs [--dry-run] [--days N]
import { connect, retryingFetch } from './db.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const sleepN = (ms) => new Promise((r) => setTimeout(r, ms));

const UA2 = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// airline-sites iata -> our Airline.iata (United is U5 in the DB, Rano is RN).
const IATA_ALIASES = { UN: 'U5', R4: 'RN', VM: 'VM', VK: 'VK' };
const VIDECOM = [
  { iata: 'UN', name: 'United Nigeria Airlines', base: 'https://booking.flyunitednigeria.com/VARS/Public' },
  { iata: 'VM', name: 'Max Air', base: 'https://customer2.videcom.com/MaxAir/VARS/Public' },
  { iata: 'R4', name: 'Rano Air', base: 'https://customer3.videcom.com/RanoAir/VARS/Public' },
];
// The top-10 domestic corridors the task cares about, plus the two most useful others we already
// search (Keap, Enugu->Abuja) so we don't leave a gap on busy routes.
const ROUTES = ['LOS-ABV', 'ABV-LOS', 'LOS-PHC', 'PHC-LOS', 'LOS-ENU', 'ENU-LOS', 'LOS-KAN', 'KAN-LOS', 'LOS-AKR', 'ABV-PHC', 'LOS-QOW', 'ABV-ENU', 'ENU-ABV', 'LOS-QUO', 'QUO-LOS', 'KAN-ABV', 'ABV-KAN'];
const DAYS_AHEAD = Number(process.argv.includes('--days') ? Number(process.argv[process.argv.indexOf('--days') + 1]) : (process.env.AIRLINE_SCHEDULES_DAYS || 14));

const get = (url, init = {}, timeoutMs = 20000) => retryingFetch({ label: url, timeoutMs, delays: [2000, 5000, 15000] })(url, init);
const addDay = (date, n = 1) => new Date(Date.parse(date + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const nextDates = (today, n) => [...Array(n)].map((_, i) => addDay(today, i));
const varsDate = (iso, sep) => { const [y, m, d] = iso.split('-'); return [d, MON[+m - 1], y].join(sep); }; // 14-Dec-2026 / 14 Dec 2026
const normNumber = (n) => n.slice(0, 2) + n.slice(2).replace(/^0+(?=\d)/, ''); // "UN0504" -> "UN504"

// A deterministic, idempotent id per flight instance (airline + number + Lagos day + Lagos time).
// The DB column holds UTC wall-clock; Lagos = UTC+1, so shift the departure time by +1h.
const idOf = (iata, fn, depIso) => `as_${iata}_${fn}_${new Date(Date.parse(depIso) + 3600e3).toISOString().slice(0, 16)}`;

/** Videcom: one session, one route, page through a list of dates. Returns flights with a real fare. */
async function videcom(site, route, dates) {
  const [from, to] = route.split('-');
  const jar = new Map();
  const headers = (extra = {}) => ({ 'user-agent': UA2, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...extra });
  const keep = (r) => { for (const c of r.headers.getSetCookie?.() ?? []) { const kv = c.split(';')[0]; const i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)); } };
  const page = await get(`${site.base}/CustomerPanels/requirementsBS.aspx`, { headers: headers(), signal: AbortSignal.timeout(30000) });
  keep(page);
  const html = await page.text();
  const val = (n) => html.match(new RegExp(`name="${n}"[^>]*value="([^"]*)"`))?.[1];
  const sid = val('VarsSessionID'), rqtm = val('rqtm');
  if (!sid) return [];
  // Skip airlines that don't fly from this airport (the origin list is in the page).
  const origins = html.match(/name="Origin"[\s\S]*?<\/select>/)?.[0];
  if (origins && !origins.includes(`value="${from}"`)) return [];
  const ws = async (method, body) => {
    const r = await get(`${site.base}/WebServices/AvailabilityWS.asmx/${method}?VarsSessionID=${sid}`, {
      method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(30000),
      headers: headers({ 'content-type': 'application/json; charset=UTF-8', 'x-requested-with': 'XMLHttpRequest' }),
    });
    keep(r);
    const j = await r.json().catch(() => null);
    return j?.d?.Result === 'OK' ? String(j.d.Data ?? '') : null;
  };
  if (!(await ws('GetFlightAvailability', {
    FormData: { x: 0, y: 0, rqtm, Origin: [from], VarsSessionID: sid, IsOpenReturn: false, Destination: [to], DepartureDate: [varsDate(dates[0], '-')],
      ReturnDate: null, Currency: 'NGN', DisplayCurrency: '', Adults: '1', Children: '0', SmallChildren: 0, Seniors: 0, Students: 0, Infants: '0',
      Youths: 0, Teachers: 0, SeatedInfants: 0, EVoucher: '', recaptcha: 'SHOW', SearchUser: 'PUBLIC', SearchSource: 'requirementsBS' },
    IsMMBChangeFlightMode: false, IsRefineSerach: false,
  }))) return [];

  const out = [];
  for (const date of dates) {
    const day = await ws('ChangeDay', { ChangeDayRequest: { VarsSessionID: sid, Zone: 'PUBLIC', NewDay: varsDate(date, ' '), PanelIndex: 0, JustDayBar: false } });
    if (!day) continue;
    for (const row of day.split(/id="flt_row_\d+_\d+"/).slice(1)) {
      const times = [...row.matchAll(/class="time"\s*>(\d{2}:\d{2})</g)].map((x) => x[1]);
      const num = row.match(/class="flightnumber"\s*>\s*([A-Z0-9]+)\s*</)?.[1];
      const price = Number(row.match(/fare-price-small[^>]*data-original-amount='(\d+)'/)?.[1]);
      if (!num || times.length !== 2 || !price || !/Non-stop/i.test(row)) continue; // nonstop + priced only
      const dep = new Date(`${date}T${times[0]}:00+01:00`).toISOString();
      const arr = new Date(`${times[1] < times[0] ? addDay(date) : date}T${times[1]}:00+01:00`).toISOString();
      out.push({ iata: site.iata, fn: normNumber(num), from, to, dep, arr, price, seats: null, cabin: null, aircraft: null });
    }
    await sleepN(200); // be polite to the airline's server
  }
  return out;
}

/** ValueJet: one JSON call per route/date; a 400 means the route isn't flown. */
async function valuejet(route, date) {
  const [from, to] = route.split('-');
  const qs = new URLSearchParams({ from, to, on: date, adult: '1', child: '0', infant: '0' });
  const r = await get(`https://api.flyvaluejet.com/ibe/flight/search?${qs}`, {
    signal: AbortSignal.timeout(30000), headers: { 'user-agent': UA2, origin: 'https://www.flyvaluejet.com', referer: 'https://www.flyvaluejet.com/' },
  });
  if (r.status === 400) return []; // route not flown by ValueJet
  if (!r.ok) throw new Error(`VK ${route} ${date}: HTTP ${r.status}`);
  const journeys = (await r.json())?.data?._ ?? [];
  const byNumber = new Map();
  for (const j of journeys) {
    if (j.combinations.length !== 1 || !(j.amount?.total > 0)) continue; // priced, nonstop only
    const c = j.combinations[0];
    const key = normNumber(`VK${c.number}`);
    const f = byNumber.get(key) ?? { iata: 'VK', fn: key, from: c.from, to: c.to, dep: new Date(c.departure.date_time).toISOString(), arr: new Date(c.arrival.date_time).toISOString(), price: Infinity, seats: c.count ?? null, cabin: null, aircraft: c.info?.equipment ? c.info.equipment.toUpperCase() : null };
    f.price = Math.min(f.price, Math.round(j.amount.total));
    if (f.seats == null && c.count != null) f.seats = c.count;
    byNumber.set(key, f);
  }
  return [...byNumber.values()];
}

/**
 * Fetch real flights from the airline websites and (unless --dry-run) upsert them into the Flight table.
 * Returns a report: { byRoute, byAirline, stored, updated, errors }.
 */
export async function syncAirlineSchedules({ sql, dry = false, today }) {
  const dates = nextDates(today, DAYS_AHEAD);
  const airlineRows = await sql.query(`select id, iata from "Airline" where iata is not null`);
  const airlines = new Map(airlineRows.map((a) => [a.iata, a.id]));
  const airportRows = await sql.query(`select id, code from "Airport"`);
  const airports = new Map(airportRows.map((a) => [a.code, a.id]));
  const routeRows = await sql.query(`select id, "originId" o, "destinationId" d from "Route"`);
  const routes = new Map(routeRows.map((r) => [`${airports.get(r.o)}-${airports.get(r.d)}`, r.id]));
  const routeKey = (o, d) => `${o}-${d}`;

  const out = { byRoute: {}, byAirline: {}, stored: 0, updated: 0, errors: [] };
  const store = new Map(); // id -> row

  const add = (f) => {
    const iata = IATA_ALIASES[f.iata] ?? f.iata;
    if (!airlines.get(iata)) return; // airline not in DB yet
    const o = airports.get(f.from), d = airports.get(f.to);
    if (!o || !d) return;
    if (!Number.isFinite(f.price) || !(f.price > 0)) return; // only real fares
    const id = idOf(iata, f.fn, f.dep);
    const row = { id, fn: f.fn, airlineId: airlines.get(iata), routeId: routes.get(routeKey(f.from, f.to)) ?? null,
      o, d, dep: f.dep, arr: f.arr, dur: Math.round((Date.parse(f.arr) - Date.parse(f.dep)) / 60000),
      price: Math.round(f.price / 100) * 100, seats: f.seats ?? 120, at: new Date().toISOString() };
    const prev = store.get(id);
    store.set(id, prev && Number.isFinite(prev.price) ? { ...row, price: Math.min(prev.price, row.price) } : row); // cheapest known fare
    out.byAirline[iata] = (out.byAirline[iata] ?? 0) + 1;
    out.byRoute[`${f.from}-${f.to}`] = (out.byRoute[`${f.from}-${f.to}`] ?? 0) + 1;
  };

  // Each route-date job is independent; run a few workers so one slow airline can't stall the others.
  const jobs = [];
  for (const site of VIDECOM) for (const route of ROUTES) jobs.push(async () => {
    try { const flights = await videcom(site, route, dates); flights.forEach(add); } catch (e) { out.errors.push(`${site.iata} ${route}: ${e.message}`); }
  });
  for (const route of ROUTES) for (const date of dates) jobs.push(async () => {
    try { (await valuejet(route, date)).forEach(add); } catch (e) { out.errors.push(`VK ${route} ${date}: ${e.message}`); }
  });
  const queue = [...jobs];
  await Promise.all([1, 2, 3, 4, 5].map(() => (async () => { for (let job; (job = queue.shift()); ) await job(); })()));

  // Which rows already exist (by id) so we can update the fare instead of duplicating.
  const existing = new Set();
  if (store.size) {
    const ids = [...store.keys()];
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      for (const row of await sql.query(`select id from "Flight" where id = any($1::text[])`, [chunk])) existing.add(row.id);
    }
  }
  const toInsert = [...store.values()].filter((r) => !existing.has(r.id));
  const toUpdate = [...store.values()].filter((r) => existing.has(r.id));
  if (dry) { out.dry = true; out.wouldStore = toInsert.length; out.wouldUpdate = toUpdate.length; return out; }

  const ins = (fn) => toInsert.map(fn);
  if (toInsert.length) {
    await sql.query(
      `insert into "Flight" (id,"flightNumber","airlineId","routeId","originId","destinationId","departureTime","arrivalTime",duration,price,"priceSource","priceCheckedAt",currency,"availableSeats",aircraft,status)
       select id, fn, al, rt, o, d, dep::timestamptz, arr::timestamptz, dur, pr, 'airline', at::timestamptz, 'NGN', seats, ac, 'scheduled'
       from unnest($1::text[],$2::text[],$3::text[],$4::text[],$5::text[],$6::text[],$7::text[],$8::text[],$9::int[],$10::float8[],$11::text[],$12::text[],$13::int[])
         as t(id,fn,al,rt,o,d,dep,arr,dur,pr,at,ac,seats)
       on conflict (id) do nothing`,
      [ins((r) => r.id), ins((r) => r.fn), ins((r) => r.airlineId), ins((r) => r.routeId), ins((r) => r.o), ins((r) => r.d), ins((r) => r.dep), ins((r) => r.arr), ins((r) => r.dur), ins((r) => r.price), ins((r) => r.at), ins((r) => (r.ac ?? '')), ins((r) => r.seats)]);
    out.stored = toInsert.length;
  }
  const upd = (fn) => toUpdate.map(fn);
  if (toUpdate.length) {
    await sql.query(
      `update "Flight" f set price = v.price, "priceSource" = 'airline', "priceCheckedAt" = v.at::timestamptz, "departureTime" = v.dep::timestamptz,
        "arrivalTime" = v.arr::timestamptz, duration = v.dur
       from (select unnest($1::text[]) id, unnest($2::float8[]) price, unnest($3::text[]) at, unnest($4::text[]) dep, unnest($5::text[]) arr, unnest($6::int[]) dur) v
       where f.id = v.id`,
      [upd((r) => r.id), upd((r) => r.price), upd((r) => r.at), upd((r) => r.dep), upd((r) => r.arr), upd((r) => r.dur)]);
    out.updated = toUpdate.length;
  }
  return out;
}

// CLI
if (import.meta.url === `file://${process.argv[1]}`) {
  if (!process.env.DATABASE_URL) {
    for (const line of readFileSync(fileURLToPath(new URL('../.env.local', import.meta.url)), 'utf8').split('\n')) {
      const m = line.match(/^\s*DATABASE_URL\s*=\s*["']?(.*?)["']?\s*$/);
      if (m) process.env.DATABASE_URL = m[1];
    }
  }
  const dry = process.argv.includes('--dry-run');
  const today = new Date(Date.now() + 3600e3).toISOString().slice(0, 10); // Lagos date
  const sql = connect(process.env.DATABASE_URL);
  const r = await syncAirlineSchedules({ sql, dry, today, log: console.error });
  console.log(JSON.stringify(r, null, 1));
}
