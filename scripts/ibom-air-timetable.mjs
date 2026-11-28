// Ibom Air (QI) timetable.
// Ibom Air publishes no machine-readable schedule (its schedule page is empty and its Crane
// booking engine is behind Cloudflare bot protection), so this template was taken from
// Google Flights (SerpApi) nonstop results for Wed 9, Sat 12 and Sun 13 Dec 2026.
// Mon–Sat matched on the days sampled; Sunday differs on the Abuja route.
// QI640/QI641 (Sunday, no price, same times as QI521/QI522) look like codeshares — skipped.
// Re-check with Google Flights roughly monthly; update this file if times change.
//
// Fares: estimated within the range of the 33 real Ibom fares seen in that sample
// (Ibom is far pricier than our general bands). Shown as "est. fare" in the UI.
//
// Usage: node scripts/ibom-air-timetable.mjs [--dry-run]   (also run by nflightz-updater.mjs)
import { neon } from '../node_modules/@neondatabase/serverless/index.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { syncTimetable, nextDates, rnd } from './timetable-sync.mjs';

const DAYS = 30;
const MON_SAT = new Set(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
const SUN = new Set(['Sun']);
const ALL = new Set([...MON_SAT, ...SUN]);
const f = (fn, from, to, dep, arr, days) => ({ fn, from, to, dep, arr, days });

export const IBOM_SCHEDULE = [
  // Uyo <-> Lagos, 3x daily
  f('QI511', 'QUO', 'LOS', '09:30', '10:45', ALL),
  f('QI513', 'QUO', 'LOS', '13:30', '14:45', ALL),
  f('QI515', 'QUO', 'LOS', '17:30', '18:45', ALL),
  f('QI512', 'LOS', 'QUO', '07:30', '08:45', ALL),
  f('QI514', 'LOS', 'QUO', '11:30', '12:45', ALL),
  f('QI516', 'LOS', 'QUO', '15:30', '16:45', ALL),
  // Uyo <-> Abuja, 3x daily Mon–Sat
  f('QI520', 'QUO', 'ABV', '08:00', '09:15', MON_SAT),
  f('QI522', 'QUO', 'ABV', '12:00', '13:00', MON_SAT),
  f('QI528', 'QUO', 'ABV', '15:20', '16:20', MON_SAT),
  f('QI521', 'ABV', 'QUO', '10:00', '11:15', MON_SAT),
  f('QI523', 'ABV', 'QUO', '13:40', '14:40', MON_SAT),
  f('QI529', 'ABV', 'QUO', '17:00', '18:00', MON_SAT),
  // Uyo <-> Abuja, Sunday
  f('QI520', 'QUO', 'ABV', '07:30', '08:30', SUN),
  f('QI522', 'QUO', 'ABV', '17:45', '18:45', SUN),
  f('QI521', 'ABV', 'QUO', '09:15', '10:15', SUN),
  f('QI529', 'ABV', 'QUO', '19:30', '20:30', SUN),
];

// NGN [min, max] per route, from real fares ($ x ~1366 NGN/USD, Nov 2026)
const FARES = {
  'QUO-LOS': [153000, 400000],
  'LOS-QUO': [344000, 440000],
  'QUO-ABV': [227000, 361000],
  'ABV-QUO': [403000, 456000],
};
const priceFor = (v) => {
  const [a, b] = FARES[`${v.s.from}-${v.s.to}`] ?? [150000, 400000];
  return Math.round(rnd(a, b) / 100) * 100;
};

export function syncIbomAir({ sql, dry = false, today }) {
  return syncTimetable({ sql, iata: 'QI', schedules: IBOM_SCHEDULE, dates: nextDates(today, DAYS), dry, priceFor });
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
  const r = await syncIbomAir({ sql: neon(process.env.DATABASE_URL), dry: process.argv.includes('--dry-run'), today });
  console.log(JSON.stringify(r, null, 1));
}
