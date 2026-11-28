// Enugu Air (EE) timetable importer.
// Source: Enugu Air's public Videcom (VARS) schedule report — the same timetable embedded
// on https://enuguairlines.ng/schedules. No login. Google Flights does not list Enugu Air,
// so this is our only source for its flights.
//
// Sync rule for the next DAYS days (idempotent):
//   - insert scheduled EE flights we don't have (key = flight number + departure time)
//   - delete future EE flights no longer in the timetable, unless they have bookings
//   - existing flights are kept as-is (prices stay stable across runs)
// Safety: if the report parses to zero flights, nothing is changed.
//
// Usage: node scripts/enugu-air-importer.mjs [--dry-run]
// Also called by scripts/nflightz-updater.mjs (daily cron).
import { neon } from '../node_modules/@neondatabase/serverless/index.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const REPORT = 'https://booking.enuguairlines.ng/VARS/Public/FlightScheduleReport.aspx';
const DAYS = 30;
// Videcom codes -> our Airport.code where they differ (none today; Warri is QRW in both)
const AIRPORT_MAP = {};
// [max km, min NGN, max NGN] — same calibrated bands as nflightz-updater.mjs
const PRICE_BANDS = [[400, 85000, 135000], [800, 105000, 145000], [Infinity, 115000, 165000]];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const price = (km) => { const [, a, b] = PRICE_BANDS.find(([max]) => (km ?? 500) < max); return Math.round(rnd(a, b) / 100) * 100; };
const vdate = (iso) => { const [y, m, d] = iso.split('-'); return `${d}/${MON[+m - 1]}/${y}`; }; // 30/Nov/2026
const dmy = (s) => { const [d, m, y] = s.split('/'); return `${y}-${m}-${d}`; }; // 30/11/2026 -> ISO
const strip = (h) => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim();

export function parseReport(html) {
  const out = [];
  // Split into route groups: <h4>From Lagos (LOS) to Enugu (ENU)</h4> followed by report rows
  const parts = html.split(/<h4>/i).slice(1);
  for (const part of parts) {
    const head = strip(part.slice(0, part.search(/<\/h4>/i)));
    const m = head.match(/^From .*\(([A-Z]{3})\) to .*\(([A-Z]{3})\)$/);
    if (!m) continue;
    const [, from, to] = m;
    for (const row of part.matchAll(/<div class="row reportrow">([\s\S]*?)<\/div>\s*<\/div>/g)) {
      const cols = [...row[1].matchAll(/<div[^>]*>([\s\S]*?)(?=<div|$)/g)].map((c) => strip(c[1]));
      const [fn, dep, arr, freq, stops, start, end] = cols;
      if (!/^EE\d+$/.test(fn) || !/^\d\d:\d\d$/.test(dep) || !/^\d\d:\d\d$/.test(arr)) continue;
      out.push({ fn, from, to, dep, arr, days: new Set(freq.split(/\s+/)), stops: +stops || 0, start: dmy(start), end: dmy(end) });
    }
  }
  return out;
}

export async function fetchReport(fromIso, toIso) {
  const qs = `VARSSessionID=${randomUUID()}&fromdate=${vdate(fromIso)}&todate=${vdate(toIso)}&deptcty=$$$&arrcty=$$$&lang=EN`;
  const res = await fetch(`${REPORT}?${qs}`, { redirect: 'manual', headers: { 'User-Agent': 'NFlightz timetable sync (+https://flightz-melvin-eze-projects.vercel.app)' }, signal: AbortSignal.timeout(60000) });
  return res.text(); // the report body arrives with a 302 status; content is complete
}

export async function syncEnuguAir({ sql, dry = false, today }) {
  const q = (s, p = []) => sql.query(s, p);
  const dates = [...Array(DAYS)].map((_, i) => new Date(Date.parse(today) + i * 864e5).toISOString().slice(0, 10));
  const schedules = parseReport(await fetchReport(dates[0], dates.at(-1)));
  if (!schedules.length) throw new Error('Enugu Air report parsed to 0 schedules — site changed or down; nothing modified');

  const [airline] = await q(`select id from "Airline" where iata = 'EE'`);
  if (!airline) throw new Error('Airline with iata EE (Enugu Air) not found');
  const airports = new Map((await q(`select id, code from "Airport"`)).map((a) => [a.code, a.id]));
  const routes = new Map((await q(`select id, "originId" o, "destinationId" d, distance from "Route"`)).map((r) => [`${r.o}|${r.d}`, r]));

  // Expand schedules into dated flights (Lagos local time = UTC+1, no DST)
  const want = new Map();
  const skipped = new Set();
  for (const s of schedules) {
    const o = airports.get(AIRPORT_MAP[s.from] ?? s.from), d = airports.get(AIRPORT_MAP[s.to] ?? s.to);
    if (!o || !d || s.stops) { skipped.add(`${s.from}-${s.to}`); continue; } // international (DLA, LGW) or unknown
    for (const date of dates) {
      if (date < s.start || date > s.end || !s.days.has(DOW[new Date(date + 'T12:00:00Z').getUTCDay()])) continue;
      const dep = new Date(`${date}T${s.dep}:00+01:00`);
      let arr = new Date(`${date}T${s.arr}:00+01:00`);
      if (arr <= dep) arr = new Date(arr.getTime() + 864e5); // arrives after midnight
      want.set(`${s.fn}|${dep.toISOString()}`, { s, o, d, dep, arr, route: routes.get(`${o}|${d}`) });
    }
  }

  // "departureTime" is timestamp WITHOUT time zone holding UTC wall-clock (Prisma convention).
  // The neon driver parses such values in the machine's local zone, so format it in SQL instead.
  const have = await q(`select f.id, f."flightNumber" fn, to_char(f."departureTime", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') dep,
      exists(select 1 from "BookingLeg" bl where bl."flightId" = f.id) booked
    from "Flight" f where f."airlineId" = $1 and f."departureTime" >= (now() at time zone 'UTC')`, [airline.id]);
  const haveKeys = new Set(have.map((f) => `${f.fn}|${f.dep}`));

  const now = Date.now();
  const toInsert = [...want.entries()].filter(([k, v]) => !haveKeys.has(k) && v.dep.getTime() > now).map(([, v]) => v);
  const stale = have.filter((f) => !want.has(`${f.fn}|${f.dep}`));
  const toDelete = stale.filter((f) => !f.booked).map((f) => f.id);

  if (!dry) {
    if (toDelete.length) await q(`delete from "Flight" where id = any($1::text[])`, [toDelete]);
    for (let i = 0; i < toInsert.length; i += 1000) {
      const rows = toInsert.slice(i, i + 1000);
      const col = (fn) => rows.map(fn);
      await q(`insert into "Flight" (id,"flightNumber","airlineId","routeId","originId","destinationId","departureTime","arrivalTime",duration,price,currency,"availableSeats",aircraft,status)
        select id, fn, $11, rt, o, d, dep::timestamptz, arr::timestamptz, dur, pr, 'NGN', seats, null, 'scheduled'
        from unnest($1::text[],$2::text[],$3::text[],$4::text[],$5::text[],$6::text[],$7::text[],$8::int[],$9::float8[],$10::int[])
          as t(id,fn,rt,o,d,dep,arr,dur,pr,seats)`, [
        col(() => randomUUID()),
        col((v) => v.s.fn),
        col((v) => v.route?.id ?? null),
        col((v) => v.o),
        col((v) => v.d),
        col((v) => v.dep.toISOString()),
        col((v) => v.arr.toISOString()),
        col((v) => Math.round((v.arr - v.dep) / 60000)),
        col((v) => price(v.route?.distance)),
        col(() => rnd(15, 150)),
        airline.id,
      ]);
    }
  }

  const routesServed = [...new Set([...want.values()].map((v) => `${v.s.from}-${v.s.to}`))].sort();
  return { dry, schedules: schedules.length, scheduled: want.size, inserted: toInsert.length, deleted: toDelete.length,
    keptBooked: stale.length - toDelete.length, routes: routesServed.length, routesServed, skippedRoutes: [...skipped].sort() };
}

// CLI
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (!process.env.DATABASE_URL) {
    for (const line of readFileSync(fileURLToPath(new URL('../.env.local', import.meta.url)), 'utf8').split('\n')) {
      const m = line.match(/^\s*DATABASE_URL\s*=\s*["']?(.*?)["']?\s*$/);
      if (m) process.env.DATABASE_URL = m[1];
    }
  }
  const today = new Date(Date.now() + 3600e3).toISOString().slice(0, 10); // Lagos date
  const r = await syncEnuguAir({ sql: neon(process.env.DATABASE_URL), dry: process.argv.includes('--dry-run'), today });
  console.log(JSON.stringify(r, null, 1));
}
