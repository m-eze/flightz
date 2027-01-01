// NFlightz flight data updater (cron). Uses Neon serverless HTTP driver (port 443)
// because outbound TCP 5432 is blocked on the local network.
// Writes to the Prisma "Flight" table (the one the app reads). Only real flights go in:
// Enugu Air's and Ibom Air's timetables, and flights seen on Google Flights. Idempotent.
// Usage: node scripts/nflightz-updater.mjs [--dry-run]
import { connect } from './db.mjs';
import { syncEnuguAir } from './enugu-air-importer.mjs';
import { syncIbomAir } from './ibom-air-timetable.mjs';
import { syncEnuguFares } from './real-fares.mjs';
import { syncGoogleFlights } from './google-flights.mjs';
import { syncAirlineSchedules } from './airline-schedules.mjs';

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

// Lagos (WAT, UTC+1) calendar date for "today"
const lagosNow = new Date(Date.now() + 3600e3);
const today = lagosNow.toISOString().slice(0, 10);

// Delete past flights (no bookings reference them; guard anyway)
step = 'deleting past flights';
let deleted = 0, legacyDeleted = 0;
if (!DRY) {
  deleted = (await q(`with d as (delete from "Flight" f where f."departureTime" < $1::date
      and not exists (select 1 from "BookingLeg" b where b."flightId"=f.id) returning 1) select count(*)::int n from d`, [today]))[0].n;
  const legacy = await q(`select to_regclass('public.flights') t`);
  if (legacy[0].t) legacyDeleted = (await q(`with d as (delete from flights where flight_date < $1::date returning 1) select count(*)::int n from d`, [today]))[0].n;
}

step = 'syncing timetables and fares';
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
  // Airline-website schedules (United/Max Air/Rano/ValueJet): free, and the main way we cover
  // corridors Google Flights and Enugu don't. A warning if it fails, never a hard failure — the
  // timetables and Google fares above still run.
  airlines: await attempt(() => syncAirlineSchedules({ sql, dry: DRY, today })),
};

// A step that failed outright makes the whole run a failure (exit 1). Enugu Air fare errors on
// some routes are only a warning, unless no flight could be priced at all.
const failures = Object.entries({ 'Enugu Air timetable': enuguAir, 'Ibom Air timetable': ibomAir, 'Enugu Air fares': realFares.enuguAir, 'Google flights': realFares.google })
  .filter(([, r]) => r.error).map(([name, r]) => `${name}: ${r.error}`);
const routeErrors = realFares.enuguAir.errors ?? [];
if (routeErrors.length && !realFares.enuguAir.priced) failures.push(`Enugu Air fares: no flight priced (${routeErrors[0]})`);
const status = failures.length ? 'failed' : routeErrors.length ? 'warnings' : 'ok';
step = 'counting final totals';

const upcoming = await q(`select a.name, count(*)::int n from "Flight" f join "Airline" a on a.id=f."airlineId" where f."departureTime" >= $1::date group by 1 order by 1`, [today]);
console.log(JSON.stringify({ status, failures, dry: DRY, today, deletedPast: deleted, legacyDeleted,
  upcoming: Object.fromEntries(upcoming.map(r => [r.name, r.n])), enuguAir, ibomAir, realFares }, null, 1));
if (failures.length) {
  console.log(`UPDATER FAILED in ${failures.length} step(s): ${failures.join('; ')}`);
  process.exitCode = 1;
}
