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
import { connect, retryingFetch } from './db.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { syncTimetable, nextDates, rnd } from './timetable-sync.mjs';

const REPORT = 'https://booking.enuguairlines.ng/VARS/Public/FlightScheduleReport.aspx';
const DAYS = 30;
// Videcom codes -> our Airport.code where they differ (none today; Warri is QRW in both)
const AIRPORT_MAP = {};
// [max km, min NGN, max NGN] — same calibrated bands as nflightz-updater.mjs
const PRICE_BANDS = [[400, 85000, 135000], [800, 105000, 145000], [Infinity, 115000, 165000]];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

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

// Up to 3 tries of 60 s each: the report sometimes takes too long (it timed out on 29 Dec 2026).
// Every try opens its own session, so one stuck on their side can't hold up the next.
export async function fetchReport(fromIso, toIso, { fetchImpl = fetch, ...retry } = {}) {
  const url = () => `${REPORT}?VARSSessionID=${randomUUID()}&fromdate=${vdate(fromIso)}&todate=${vdate(toIso)}&deptcty=$$$&arrcty=$$$&lang=EN`;
  const get = retryingFetch({ label: 'Enugu Air timetable', timeoutMs: 60000, delays: [10000, 30000], fetchImpl: (_, init) => fetchImpl(url(), init), ...retry });
  const res = await get(REPORT, { redirect: 'manual', headers: { 'User-Agent': 'NFlightz timetable sync (+https://nflightz.vercel.app)' } });
  return res.text(); // the report body arrives with a 302 status; content is complete
}

export async function syncEnuguAir({ sql, dry = false, today }) {
  const dates = nextDates(today, DAYS);
  const schedules = parseReport(await fetchReport(dates[0], dates.at(-1)));
  if (!schedules.length) throw new Error('Enugu Air report parsed to 0 schedules — site changed or down; nothing modified');
  return syncTimetable({ sql, iata: 'EE', schedules, dates, dry, airportMap: AIRPORT_MAP, priceFor: (v) => price(v.route?.distance) });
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
  const r = await syncEnuguAir({ sql: connect(process.env.DATABASE_URL), dry: process.argv.includes('--dry-run'), today });
  console.log(JSON.stringify(r, null, 1));
}
