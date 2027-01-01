// scripts/sync-local-from-neon.mjs
//
// Refresh the LOCAL dev database (Postgres.app, database `flightz` on
// localhost:5433 — the one `next dev` talks to) from the LIVE Neon database,
// so local fixes are tested against the same data the live site reads.
//
// Safety / scope:
//   * READ-ONLY against Neon — we only SELECT from it. Neon is never written to.
//   * The ONLY target is the local Postgres database; the Neon URL in
//     .env.local is used for reading, and the local URL comes from
//     .env.development.local (or LOCAL_DATABASE_URL).
//   * It replaces the reference + flight tables (Airline, Airport, Route,
//     Flight, FlightStats) with Neon's data and LEAVES every other table
//     untouched (User, Booking, BookingLeg, Subscription, Deal, DailyCount,
//     LiveSearchCache), so local-only rows — the admin user and any local
//     bookings — survive the sync. Flights referenced by a local BookingLeg
//     and airlines referenced by a local Deal are kept rather than replaced.
//   * `--dry-run` reads Neon and prints before/after counts without writing.
//
// Why the HTTP driver for Neon: outbound TCP 5432 to Neon is blocked on this
// Mac, so — like the 6am updater — we talk to Neon over @neondatabase/serverless
// (HTTP, port 443). The local target is a plain localhost Postgres via `pg`.
//
// Usage:
//   node scripts/sync-local-from-neon.mjs            # sync for real
//   node scripts/sync-local-from-neon.mjs --dry-run  # report only, no writes
//   npm run sync:local  (and npm run sync:local -- --dry-run)

import { connect } from './db.mjs';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const DRY = process.argv.includes('--dry-run');
const here = (p) => fileURLToPath(new URL(p, import.meta.url));

function readEnvValue(path, key) {
  try {
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      const m = line.match(new RegExp(`^\\s*${key}\\s*=\\s*["']?(.*?)["']?\\s*$`));
      if (m) return m[1];
    }
  } catch { /* file missing — fine, we have defaults/env fallbacks */ }
  return undefined;
}

// Neon source URL: NEON_DATABASE_URL env, or DATABASE_URL from .env.local (read-only!).
const NEON_URL =
  process.env.NEON_DATABASE_URL || readEnvValue(here('../.env.local'), 'DATABASE_URL');

// Local target URL: LOCAL_DATABASE_URL env, or DATABASE_URL from
// .env.development.local (the local-only override `next dev` uses), or a
// Postgres.app default. Never fall back to the Neon URL by accident.
const LOCAL_URL =
  process.env.LOCAL_DATABASE_URL ||
  readEnvValue(here('../.env.development.local'), 'DATABASE_URL') ||
  `postgresql://${os.userInfo().username}@localhost:5433/flightz`;

if (!NEON_URL || NEON_URL.includes('localhost')) {
  console.error('Neon source URL missing or looks local — refusing to continue.');
  process.exit(1);
}
if (LOCAL_URL.includes('neon.tech')) {
  console.error('Refusing to write to Neon — the only target may be the local database.');
  process.exit(1);
}

// Tables replaced from Neon, in dependency order. Everything else is untouched.
const SYNC = ['Airline', 'Airport', 'Route', 'Flight', 'FlightStats'];

async function main() {
  console.log(`sync-local-from-neon ${DRY ? '(dry-run)' : ''}`);
  console.log('  Neon (read-only) :', NEON_URL.split('@')[1]);
  console.log('  Local target     :', LOCAL_URL.replace(/:[^:@/]+@/, ':***@'));

  // 1) READ everything from Neon (read-only). Timestamps come back as naive
  //    wall-clock strings via to_char — never as Dates, so local storage matches
  //    Neon's "timestamp without time zone" values exactly.
  console.log('\n[1/3] Reading Neon over HTTP...');
  const source = {};
  const neon = connect(NEON_URL);
  for (const t of SYNC) {
    const cols = await neon.query(
      `select column_name, data_type from information_schema.columns where table_name = $1 order by ordinal_position`,
      [t]
    );
    const selectList = cols.map((c) =>
      c.data_type === 'timestamp without time zone'
        ? `to_char("${c.column_name}", 'YYYY-MM-DD"T"HH24:MI:SS.MS') as "${c.column_name}"`
        : `"${c.column_name}"`
    );
    const rows = await neon.query(`select ${selectList.join(', ')} from "${t}"`);
    source[t] = { cols: cols.map((c) => c.column_name), rows };
    console.log(`  ${t.padEnd(12)} ${String(rows.length).padStart(6)} rows, ${cols.length} cols`);
  }

  // 2) Local BEFORE snapshot (counts + flight date span) and preserved rows.
  const pool = new Pool({ connectionString: LOCAL_URL, connectionTimeoutMillis: 5000 });
  const q = async (text, params) => pool.query(text, params);
  const before = {};
  for (const t of SYNC) before[t] = (await q(`select count(*)::int n from "${t}"`)).rows[0].n;
  const beforeSpan = (
    await q(`select to_char(min("departureTime"),'YYYY-MM-DD"T"HH24:MI:SS') mn, to_char(max("departureTime"),'YYYY-MM-DD"T"HH24:MI:SS') mx from "Flight"`)
  ).rows[0];
  console.log('\n[2/3] Local database BEFORE:');
  console.log('  ' + SYNC.map((t) => `${t}=${before[t]}`).join('  '));
  console.log(
    `  Flight date span: ${beforeSpan.mn ? `${beforeSpan.mn} → ${beforeSpan.mx}` : '(none)'}`
  );

  if (DRY) {
    console.log('\n[dry-run] no changes were written to the local database.');
    await pool.end();
    return;
  }

  // 3) REPLACE the target tables locally (the only thing we write). Rows that
  //    local bookings/deals depend on are kept; everything else is replaced.
  const keptFlightIds = (await q(`select "flightId" from "BookingLeg"`)).rows;
  const keptAirlineIds = (await q(`select "airlineId" from "Deal"`)).rows;
  console.log(
    `\n[3/3] Replacing local tables (keeping ${keptFlightIds.length} booking flights, ` +
      `${keptAirlineIds.length} deal airlines)...`
  );
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const keepFlights = keptFlightIds.length ? `'${keptFlightIds.map((r) => r.flightId).join("','")}'` : '';
    const keepAirlines = keptAirlineIds.length ? `'${keptAirlineIds.map((r) => r.airlineId).join("','")}'` : '';
    // Delete in FK-safe order; keep rows the preserved local data still points at.
    await client.query(`DELETE FROM "FlightStats"`);
    await client.query(
      keepFlights
        ? `DELETE FROM "Flight" WHERE "id" NOT IN (${keepFlights})`
        : `DELETE FROM "Flight"`
    );
    await client.query(
      `DELETE FROM "Route" WHERE "id" NOT IN (
         SELECT DISTINCT "routeId" FROM "Flight" WHERE "routeId" IS NOT NULL)`
    );
    await client.query(
      keepAirlines
        ? `DELETE FROM "Airline" WHERE "id" NOT IN (${keepAirlines})`
        : `DELETE FROM "Airline"`
    );
    await client.query(
      `DELETE FROM "Airport" WHERE "id" NOT IN (
         SELECT "originId" FROM "Route") AND "id" NOT IN (
         SELECT "destinationId" FROM "Route") AND "id" NOT IN (
         SELECT "originId" FROM "Flight") AND "id" NOT IN (
         SELECT "destinationId" FROM "Flight")`
    );
    // Insert in dependency order; ON CONFLICT keeps the rows we deliberately
    // preserved above, and makes a second run of the same sync a no-op.
    for (const t of ['Airline', 'Airport', 'Route', 'FlightStats', 'Flight']) {
      const { cols, rows } = source[t];
      const names = cols.map((c) => `"${c}"`).join(', ');
      const BATCH = 250;
      let inserted = 0;
      for (let i = 0; i < rows.length; i += BATCH) {
        const chunk = rows.slice(i, i + BATCH);
        const params = [];
        // pg uses $1..$n placeholders (never "?"), numbered across the whole statement.
        const values = chunk.map((r) =>
          `(${cols.map((c) => {
            params.push(r[c]);
            return `$${params.length}`;
          }).join(', ')})`
        );
        const res = await client.query(
          `INSERT INTO "${t}" (${names}) VALUES ${values.join(', ')} ON CONFLICT ("id") DO NOTHING`,
          params
        );
        inserted += res.rowCount;
      }
      console.log(`  ${t.padEnd(12)} replaced: ${rows.length} from Neon, ${inserted} new, ${rows.length - inserted} kept/already local`);
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }

  // 4) AFTER snapshot + report.
  const after = {};
  for (const t of SYNC) after[t] = (await q(`select count(*)::int n from "${t}"`)).rows[0].n;
  const afterSpan = (
    await q(`select to_char(min("departureTime"),'YYYY-MM-DD"T"HH24:MI:SS') mn, to_char(max("departureTime"),'YYYY-MM-DD"T"HH24:MI:SS') mx from "Flight"`)
  ).rows[0];
  const preserved = {};
  for (const t of ['User', 'Booking', 'BookingLeg', 'Subscription', 'Deal', 'DailyCount', 'LiveSearchCache']) {
    preserved[t] = (await q(`select count(*)::int n from "${t}"`)).rows[0].n;
  }
  await pool.end();

  console.log('\nLocal database AFTER:');
  console.log('  ' + SYNC.map((t) => `${t}=${after[t]}`).join('  '));
  console.log(
    `  Flight date span: ${afterSpan.mn ? `${afterSpan.mn} → ${afterSpan.mx}` : '(none)'}`
  );

  console.log('\nbefore → after');
  for (const t of SYNC) {
    console.log(`  ${t.padEnd(12)} ${String(before[t]).padStart(7)} → ${String(after[t]).padStart(7)}`);
  }
  console.log(
    '  preserved (untouched): ' +
      Object.entries(preserved).map(([k, v]) => `${k}=${v}`).join(', ')
  );
  console.log('  DONE.');
}

main().catch((e) => {
  console.error('SYNC FAILED:', e?.stack ?? e);
  process.exit(1);
});
