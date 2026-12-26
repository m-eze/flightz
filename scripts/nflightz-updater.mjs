// NFlightz flight data updater (cron). Uses Neon serverless HTTP driver (port 443)
// because outbound TCP 5432 is blocked on the local network.
// Writes to the Prisma "Flight" table (the one the app reads). Idempotent: tops up
// each airline/route/day to a target frequency, never duplicating existing flights.
// Usage: node scripts/nflightz-updater.mjs [--dry-run]
import { connect } from './db.mjs';
import { randomUUID } from 'node:crypto';
import { syncEnuguAir } from './enugu-air-importer.mjs';
import { syncIbomAir } from './ibom-air-timetable.mjs';
import { syncEnuguFares } from './real-fares.mjs';
import { syncGoogleFlights } from './google-flights.mjs';

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DRY = process.argv.includes('--dry-run');

// Any crash ends with one clear line (stdout, so the cron report has it) and exit code 1.
let step = 'starting up';
process.on('uncaughtException', (e) => {
  console.error(e);
  console.log(`UPDATER FAILED while ${step}: ${e?.message ?? e}`);
  process.exit(1);
});
// Settings from env, else from .env.local at the project root (never hardcode secrets)
try {
  const envFile = fileURLToPath(new URL('../.env.local', import.meta.url));
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*(DATABASE_URL|SERPAPI_KEY|GOOGLE_FLIGHTS_SYNC)\s*=\s*["']?(.*?)["']?\s*$/);
    if (m) process.env[m[1]] ||= m[2];
  }
} catch {}
if (!process.env.DATABASE_URL) { console.error('DATABASE_URL not set (env or .env.local)'); process.exit(1); }
const sql = connect(process.env.DATABASE_URL);
const q = (s, p = []) => sql.query(s, p);
const DAYS = 30;

// Lagos (WAT, UTC+1) calendar date for "today"
const lagosNow = new Date(Date.now() + 3600e3);
const today = lagosNow.toISOString().slice(0, 10);
const dates = [...Array(DAYS)].map((_, i) => new Date(Date.parse(today) + i * 864e5).toISOString().slice(0, 10));

const hash = (s) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

// Airline|ORIGIN-DEST combos the airline doesn't fly (route audit) — never generated.
const BLOCKED = new Set(JSON.parse(readFileSync(new URL('./data/route-blocklist.json', import.meta.url), 'utf8')).routes);
// rule(o, d) -> flights/day on route o->d (0 = not flown)
const AIRLINES = [
  { iata: 'P4', rule: (o, d) => (hash(o + d) % 100 < 30 ? 2 : 0) },            // 30% of all routes (stable subset)
  { iata: 'VM', rule: (o, d) => (o === 'KAN' && ['ABV','LOS','PHC','YOL','MIU','DKA','BCU'].includes(d) ? 2 : 0) },
  // QI (Ibom Air) comes from scripts/ibom-air-timetable.mjs (real timetable), not generated here
  { iata: 'N2', rule: (o) => (o === 'ABV' || o === 'LOS' ? 1 : 0) },
  { iata: 'W3', rule: (o, d) => (o === 'LOS' || d === 'LOS' ? 1 : 0) },
  { iata: 'VK', rule: (o, d) => (o === 'LOS' || d === 'LOS' ? 1 : 0) },
  { iata: 'Q9', rule: (o, d) => (o === 'LOS' || d === 'LOS' ? 1 : 0) },
  { iata: 'U5', rule: (o, d) => (o === 'ENU' || d === 'ENU' ? 1 : 0) },
];

// Fare bands (NGN, one way, economy) calibrated on 45 real Google Flights fares across
// 10 routes (via SerpApi, Nov 2026): p10-p90 = 83k-135k (<400 km), 120k-143k (400-800 km),
// 117k-146k (800+ km). Real fares barely track distance. Ibom Air (~344k) excluded as an outlier.
// Keep in sync with PRICE_BANDS in scripts/reprice-flights.mjs.
const PRICE_BANDS = [[400, 85000, 135000], [800, 105000, 145000], [Infinity, 115000, 165000]];
const price = (km) => {
  const [, a, b] = PRICE_BANDS.find(([max]) => km < max);
  return Math.round(rnd(a, b) / 100) * 100;
};
const aircraft = (km) => km < 400 ? ['Bombardier Q400', 'CRJ-900', 'Embraer 190'][rnd(0, 2)]
  : km < 800 ? ['Embraer 190', 'Boeing 737', 'CRJ-900'][rnd(0, 2)] : ['Boeing 737', 'Boeing 737-800'][rnd(0, 1)];

step = 'reading airlines, routes and flights';
const airlines = Object.fromEntries((await q(`select id, iata from "Airline" where iata = any($1)`, [AIRLINES.map(a => a.iata)])).map(r => [r.iata, r.id]));
const routes = await q(`select r.id, r."originId", r."destinationId", r.distance, o.code o, d.code d
  from "Route" r join "Airport" o on o.id=r."originId" join "Airport" d on d.id=r."destinationId"`);

// Step 2: existing future counts per airline/route/day
const existing = new Map();
for (const r of await q(`select a.iata, f."routeId", f."departureTime"::date::text as dday, count(*)::int n, bool_or(f.id like 'gf\\_%') google
  from "Flight" f join "Airline" a on a.id=f."airlineId"
  where f."departureTime" >= $1::date and f."departureTime" < $2::date + 1 group by 1,2,3`, [today, dates.at(-1)])) {
  existing.set(`${r.iata}|${r.routeId}|${r.dday}`, r.google ? Infinity : r.n); // Google's real flights are stored: don't add generated ones
}
const before = await q(`select a.iata, count(f.id)::int n from "Airline" a left join "Flight" f on f."airlineId"=a.id and f."departureTime" >= $1::date where a.iata = any($2) group by 1`, [today, AIRLINES.map(a => a.iata)]);

// Step 5: delete past flights (no bookings reference them; guard anyway)
step = 'deleting past flights';
let deleted = 0, legacyDeleted = 0;
if (!DRY) {
  deleted = (await q(`with d as (delete from "Flight" f where f."departureTime" < $1::date
      and not exists (select 1 from "BookingLeg" b where b."flightId"=f.id) returning 1) select count(*)::int n from d`, [today]))[0].n;
  const legacy = await q(`select to_regclass('public.flights') t`);
  if (legacy[0].t) legacyDeleted = (await q(`with d as (delete from flights where flight_date < $1::date returning 1) select count(*)::int n from d`, [today]))[0].n;
}

// Step 3/4: generate
step = 'adding generated flights';
const rows = [];
const breakdown = {}, routeCount = {};
for (const al of AIRLINES) {
  breakdown[al.iata] = 0; routeCount[al.iata] = 0;
  const airlineId = airlines[al.iata];
  if (!airlineId) { console.warn('Missing airline', al.iata); continue; }
  for (const r of routes) {
    const target = BLOCKED.has(`${al.iata}|${r.o}-${r.d}`) ? 0 : al.rule(r.o, r.d);
    if (!target) continue;
    routeCount[al.iata]++;
    const km = r.distance ?? 500;
    const dur = Math.round(km / 650 * 60 + 25);
    for (const day of dates) {
      const need = target - (existing.get(`${al.iata}|${r.id}|${day}`) || 0);
      for (let k = 0; k < need; k++) {
        // spread departures 06:00-20:00
        const slot = target > 1 ? Math.floor(6 * 60 + (k + 0.5) * (14 * 60 / Math.max(need, 1))) + rnd(-30, 30) : rnd(6 * 60, 20 * 60);
        const dep = new Date(`${day}T00:00:00Z`); dep.setUTCMinutes(Math.min(Math.max(slot, 6 * 60), 20 * 60 + 30));
        const arr = new Date(dep.getTime() + dur * 60e3);
        rows.push([randomUUID(), `${al.iata}${rnd(100, 999)}`, airlineId, r.id, r.originId, r.destinationId,
          dep.toISOString().slice(0, 19).replace('T', ' '), arr.toISOString().slice(0, 19).replace('T', ' '),
          dur, price(km), rnd(15, 150), aircraft(km)]);
        breakdown[al.iata]++;
      }
    }
  }
}

if (!DRY) {
  const cols = (i) => rows.map(r => r[i]);
  for (let i = 0; i < rows.length; i += 2000) {
    const chunk = rows.slice(i, i + 2000);
    const c = (j) => chunk.map(r => r[j]);
    await q(`insert into "Flight" (id,"flightNumber","airlineId","routeId","originId","destinationId","departureTime","arrivalTime",duration,price,currency,"availableSeats",aircraft,status)
      select id,fn,al,rt,o,d,dep::timestamp,arr::timestamp,dur,pr,'NGN',seats,ac,'scheduled'
      from unnest($1::text[],$2::text[],$3::text[],$4::text[],$5::text[],$6::text[],$7::text[],$8::text[],$9::int[],$10::float8[],$11::int[],$12::text[])
        as t(id,fn,al,rt,o,d,dep,arr,dur,pr,seats,ac)
      on conflict (id) do nothing`, [c(0), c(1), c(2), c(3), c(4), c(5), c(6), c(7), c(8), c(9), c(10), c(11)]);
  }
}

// Enugu Air (EE): real timetable from its public Videcom schedule report (not on Google Flights).
// Failures here must not break the main update.
let enuguAir;
try {
  enuguAir = await syncEnuguAir({ sql, dry: DRY, today });
  delete enuguAir.routesServed;
} catch (e) {
  enuguAir = { error: e instanceof Error ? e.message : String(e) };
}

let ibomAir;
try {
  ibomAir = await syncIbomAir({ sql, dry: DRY, today });
  delete ibomAir.routesServed;
} catch (e) {
  ibomAir = { error: e instanceof Error ? e.message : String(e) };
}

// Real fares (after the timetables, so new rows get priced): Enugu Air's website + Google.
// Separate attempts, so one source failing doesn't skip the other.
const attempt = async (fn) => { try { return await fn(); } catch (e) { return { error: e instanceof Error ? e.message : String(e) }; } };
const realFares = {
  enuguAir: await attempt(() => syncEnuguFares({ sql, dry: DRY })),
  google: await attempt(() => syncGoogleFlights({ sql, dry: DRY, today, enabled: process.env.GOOGLE_FLIGHTS_SYNC === 'on', apiKey: process.env.SERPAPI_KEY })),
};

// A step that failed outright makes the whole run a failure (exit 1). Enugu Air fare errors on
// some routes are only a warning, unless no flight could be priced at all.
const failures = Object.entries({ 'Enugu Air timetable': enuguAir, 'Ibom Air timetable': ibomAir, 'Enugu Air fares': realFares.enuguAir, 'Google flights': realFares.google })
  .filter(([, r]) => r.error).map(([name, r]) => `${name}: ${r.error}`);
const routeErrors = realFares.enuguAir.errors ?? [];
if (routeErrors.length && !realFares.enuguAir.priced) failures.push(`Enugu Air fares: no flight priced (${routeErrors[0]})`);
const status = failures.length ? 'failed' : routeErrors.length ? 'warnings' : 'ok';
step = 'counting final totals';

const after = DRY ? [] : await q(`select a.iata, count(f.id)::int n from "Airline" a left join "Flight" f on f."airlineId"=a.id where a.iata = any($1) group by 1`, [AIRLINES.map(a => a.iata)]);
console.log(JSON.stringify({ status, failures, dry: DRY, today, window: [dates[0], dates.at(-1)], deletedPast: deleted, legacyDeleted, created: rows.length,
  breakdown, routeCount, futureBefore: Object.fromEntries(before.map(r => [r.iata, r.n])), totalAfter: Object.fromEntries(after.map(r => [r.iata, r.n])), enuguAir, ibomAir, realFares }, null, 1));
if (failures.length) {
  console.log(`UPDATER FAILED in ${failures.length} step(s): ${failures.join('; ')}`);
  process.exitCode = 1;
}
