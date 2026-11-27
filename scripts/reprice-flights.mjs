// One-off: reprice upcoming DB flights with the calibrated fare bands used by
// nflightz-updater.mjs (synthetic prices were ~2.5x below real fares).
// Only touches flights that haven't departed and have no bookings.
// Usage: node scripts/reprice-flights.mjs [--dry-run]
import { neon } from '../node_modules/@neondatabase/serverless/index.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

if (!process.env.DATABASE_URL) {
  const envFile = fileURLToPath(new URL('../.env.local', import.meta.url));
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*DATABASE_URL\s*=\s*["']?(.*?)["']?\s*$/);
    if (m) process.env.DATABASE_URL = m[1];
  }
}
const sql = neon(process.env.DATABASE_URL);
const DRY = process.argv.includes('--dry-run');

// [max km, min NGN, max NGN] — keep in sync with nflightz-updater.mjs
const PRICE_BANDS = [[400, 85000, 135000], [800, 105000, 145000], [Infinity, 115000, 165000]];

const caseExpr = PRICE_BANDS.map(([max, a, b]) =>
  `${Number.isFinite(max) ? `WHEN coalesce(r.distance, 500) < ${max} THEN` : 'ELSE'} round((${a} + random() * ${b - a}) / 100) * 100`
).join(' ');

const where = `f."departureTime" >= now()
  AND NOT EXISTS (SELECT 1 FROM "BookingLeg" bl WHERE bl."flightId" = f.id)`;

const before = await sql.query(`SELECT count(*)::int n, round(avg(price)) avg, min(price) min, max(price) max FROM "Flight" f WHERE ${where}`);
console.log('before', before[0]);
if (!DRY) {
  const r = await sql.query(`UPDATE "Flight" f SET price = CASE ${caseExpr} END
    FROM "Route" r WHERE r.id = f."routeId" AND ${where} RETURNING f.id`);
  console.log('updated', r.length);
  const after = await sql.query(`SELECT count(*)::int n, round(avg(price)) avg, min(price) min, max(price) max FROM "Flight" f WHERE ${where}`);
  console.log('after', after[0]);
}
