// Daily route-health check: queries the LIVE NFlightz API for the top-10 domestic corridors on
// a date ~1 week out, logs the per-route counts (the trend is visible in the run summary), and
// fails the run if a corridor that is served returns 0. Run by .github/workflows/route-health.yml.
//
// A corridor is "served" when Enugu Air, Google Flights or the airline-website sources put flights
// for it in the database. LOS-AKR (Lagos->Akure) is genuinely unserved — no airline we can reach
// (United/Max Air/Rano/ValueJet, or Google Flights) flies it — so it is in EXPECTED_ZERO and does
// not fail the check. Add a corridor here only while it is truly unserved; remove it once a source
// starts returning flights so a real gap is caught again.
const BASE = (process.env.NFLIGHTZ_URL || 'https://flightz-melvin-eze-projects.vercel.app').replace(/\/$/, '');
// The ten corridors the task cares about, in the order the task lists them.
const ROUTES = ['LOS-ABV', 'ABV-LOS', 'LOS-PHC', 'PHC-LOS', 'LOS-ENU', 'ENU-LOS', 'LOS-KAN', 'KAN-LOS', 'LOS-AKR', 'ABV-PHC'];
const EXPECTED_ZERO = new Set(['LOS-AKR']);
// Probe a couple of dates ~1 week out: a corridor is only "down" if it is 0 on every date checked,
// so a single day a route doesn't fly can't fail the check. Both sit inside the updater's 14-day
// schedule window, so they're always covered once the daily update has run.
const PROBE_DAYS = [7, 10];
const addLagosDays = (n) => new Date(Date.now() + 3600e3 + n * 864e5).toISOString().slice(0, 10);

async function count(route, date) {
  const [from, to] = route.split('-');
  const url = `${BASE}/api/flights/search?from=${from}&to=${to}&depart=${date}&pax=1`;
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return data.total ?? (data.flights?.length ?? 0);
}

async function main() {
  const dates = PROBE_DAYS.map(addLagosDays);
  const rows = {}; // route -> { date: count }
  for (const route of ROUTES) {
    rows[route] = {};
    for (const date of dates) {
      try {
        rows[route][date] = await count(route, date);
      } catch (e) {
        rows[route][date] = `error: ${e.message}`;
      }
    }
  }

  // Trend table for the run summary.
  console.log(`# Route health — ${new Date().toISOString()}`);
  console.log('');
  console.log(`| Route | ${dates.map((d) => d).join(' | ')} |`);
  console.log(`|---|${dates.map(() => '---').join('|')}|`);
  for (const route of ROUTES) {
    console.log(`| ${route} | ${dates.map((d) => rows[route][d] ?? 0).join(' | ')} |`);
  }

  // Fail only on a served corridor that is 0 on every date probed.
  const down = ROUTES.filter((route) =>
    !EXPECTED_ZERO.has(route) &&
    dates.every((d) => rows[route][d] === 0));
  const errored = ROUTES.filter((route) => dates.some((d) => typeof rows[route][d] === 'string'));
  console.log('');
  console.log(`Down (0 on every date, served): ${down.length ? down.join(', ') : 'none'}`);
  console.log(`Errored: ${errored.length ? errored.join(', ') : 'none'}`);
  if (down.length) {
    console.error(`HEALTH CHECK FAILED: ${down.length} served corridor(s) returned 0: ${down.join(', ')}`);
    process.exit(1);
  }
  if (errored.length) {
    console.error(`HEALTH CHECK FAILED: ${errored.length} corridor(s) errored: ${errored.join(', ')}`);
    process.exit(1);
  }
  console.log('HEALTH CHECK PASSED');
}

main().catch((e) => { console.error(e); process.exit(1); });
