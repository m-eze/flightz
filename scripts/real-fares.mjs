// Real fares for flights in our database (run daily by nflightz-updater.mjs).
//
// - Enugu Air (EE): reads the "from" fare per flight from Enugu Air's public Videcom
//   booking engine (booking.enuguairlines.ng), the same page a customer sees: one
//   availability search per route, then one ChangeDay call per date. No login.
// - Ibom Air (QI) and anything else Google has priced: copies a Google Flights fare
//   from LiveSearchCache when Google priced that exact flight on that exact date.
//
// Sets Flight.price + priceSource ("airline" | "google") + priceCheckedAt. Flights
// with no real fare keep priceSource null, and the site shows "Check the airline's
// price" for them instead of a number. Never deletes rows.
//
// Usage: node scripts/real-fares.mjs [--dry-run]

const VARS = 'https://booking.enuguairlines.ng/vars/public';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const varsDate = (iso, sep) => { const [y, m, d] = iso.split('-'); return [d, MON[+m - 1], y].join(sep); }; // 14-Dec-2026 / 14 Dec 2026

function videcomSession() {
  const jar = new Map();
  const headers = (extra = {}) => ({ 'user-agent': UA, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...extra });
  const keep = (r) => { for (const c of r.headers.getSetCookie?.() ?? []) { const kv = c.split(';')[0]; const i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)); } };
  let sid, rqtm;
  const ws = async (method, body) => {
    const r = await fetch(`${VARS}/WebServices/AvailabilityWS.asmx/${method}?VarsSessionID=${sid}`, {
      method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(30000),
      headers: headers({ 'content-type': 'application/json; charset=UTF-8', 'x-requested-with': 'XMLHttpRequest' }),
    });
    keep(r);
    if (!r.ok) throw new Error(`Videcom ${method} HTTP ${r.status}`);
    const j = await r.json();
    if (j?.d?.Result !== 'OK') throw new Error(`Videcom ${method}: ${j?.d?.Result ?? 'no result'}`);
    return j.d.Data ?? '';
  };
  return {
    async open() {
      const r = await fetch(`${VARS}/CustomerPanels/requirementsBS.aspx`, { headers: headers(), signal: AbortSignal.timeout(30000) });
      keep(r);
      const html = await r.text();
      const val = (n) => html.match(new RegExp(`name="${n}"[^>]*value="([^"]*)"`))?.[1];
      sid = val('VarsSessionID'); rqtm = val('rqtm');
      if (!sid) throw new Error('Videcom: no session id');
    },
    search: (from, to, date) => ws('GetFlightAvailability', {
      FormData: { x: 0, y: 0, rqtm, Origin: [from], VarsSessionID: sid, IsOpenReturn: false, Destination: [to], DepartureDate: [varsDate(date, '-')],
        ReturnDate: null, Currency: 'NGN', DisplayCurrency: '', Adults: '1', Children: '0', SmallChildren: 0, Seniors: 0, Students: 0, Infants: '0',
        Youths: 0, Teachers: 0, SeatedInfants: 0, EVoucher: '', recaptcha: 'SHOW', SearchUser: 'PUBLIC', SearchSource: 'requirementsBS' },
      IsMMBChangeFlightMode: false, IsRefineSerach: false,
    }),
    day: (date) => ws('ChangeDay', { ChangeDayRequest: { VarsSessionID: sid, Zone: 'PUBLIC', NewDay: varsDate(date, ' '), PanelIndex: 0, JustDayBar: false } }),
  };
}

/** Flights on the selected day: [{ flightNumber, time: 'HH:MM', price }]; sold-out rows have no price. */
export function parseDay(html) {
  return html.split(/id="flt_row_\d+_\d+"/).slice(1).map((row) => ({
    time: row.match(/class="time"\s*>(\d{2}:\d{2})</)?.[1],
    flightNumber: row.match(/class="flightnumber"\s*>\s*([A-Z0-9]+)\s*</)?.[1],
    price: Number(row.match(/fare-price-small[^>]*data-original-amount='(\d+)'/)?.[1]) || null,
  })).filter((f) => f.flightNumber && f.time);
}

export async function syncEnuguFares({ sql, dry = false, log = () => {} }) {
  const rows = await sql`
    select f.id, f."flightNumber" fn, o.code orig, d.code dest,
      to_char((f."departureTime" at time zone 'UTC') at time zone 'Africa/Lagos', 'YYYY-MM-DD') dep_day,
      to_char((f."departureTime" at time zone 'UTC') at time zone 'Africa/Lagos', 'HH24:MI') hm,
      f.price, f."priceSource" src
    from "Flight" f join "Airline" a on a.id = f."airlineId"
      join "Airport" o on o.id = f."originId" join "Airport" d on d.id = f."destinationId"
    where a.iata = 'EE' and f.status = 'scheduled' and f."departureTime" > (now() at time zone 'UTC')`;
  const byRoute = new Map();
  for (const r of rows) {
    const k = `${r.orig}-${r.dest}`;
    if (!byRoute.has(k)) byRoute.set(k, new Map());
    const days = byRoute.get(k);
    if (!days.has(r.dep_day)) days.set(r.dep_day, []);
    days.get(r.dep_day).push(r);
  }
  const out = { flights: rows.length, priced: 0, changed: 0, soldOutOrMissing: 0, calls: 0, errors: [] };
  const updates = [];
  // Routes run 4 at a time (each in its own session); ~1.5 s per call, so a full
  // 30-day sync of ~28 routes takes about 6 minutes.
  const queue = [...byRoute];
  const worker = async () => { for (let job; (job = queue.shift()); ) await doRoute(...job); };
  async function doRoute(route, days) {
    const [from, to] = route.split('-');
    const dates = [...days.keys()].sort();
    try {
      const s = videcomSession();
      await s.open();
      await s.search(from, to, dates[0]);
      out.calls += 2;
      for (const date of dates) {
        const found = parseDay(await s.day(date));
        out.calls++;
        for (const f of days.get(date)) {
          const hit = found.find((x) => x.flightNumber === f.fn && x.time === f.hm) ?? found.find((x) => x.flightNumber === f.fn);
          if (!hit?.price) { out.soldOutOrMissing++; continue; }
          out.priced++;
          if (Math.round(f.price) !== hit.price || f.src !== 'airline') out.changed++;
          updates.push([f.id, hit.price]);
        }
        await sleep(250); // be polite to the airline's server
      }
      log(`EE ${route}: ${dates.length} days`);
    } catch (e) {
      out.errors.push(`${route}: ${e.message}`);
    }
  }
  await Promise.all([1, 2, 3, 4].map(worker));
  if (!dry && updates.length) {
    for (let i = 0; i < updates.length; i += 500) {
      const chunk = updates.slice(i, i + 500);
      await sql.query(
        `update "Flight" f set price = v.price, "priceSource" = 'airline', "priceCheckedAt" = now() at time zone 'UTC'
         from (select unnest($1::text[]) id, unnest($2::float8[]) price) v where f.id = v.id`,
        [chunk.map((u) => u[0]), chunk.map((u) => u[1])],
      );
    }
  }
  return out;
}

/** Copy Google Flights fares (same flight, same date) from LiveSearchCache into our rows. */
export async function syncGoogleFares({ sql, dry = false }) {
  const caches = await sql`select key, payload, "createdAt" from "LiveSearchCache" where key like 'serpapi:%' order by "createdAt" asc`;
  const fares = new Map(); // "QI512|2026-12-07" -> { price, at }
  for (const c of caches) {
    const date = c.key.split(':')[2];
    for (const f of c.payload ?? []) if (typeof f.price === 'number' && f.price > 0) fares.set(`${f.flightNumber}|${date}`, { price: f.price, at: c.createdAt });
  }
  const rows = await sql`
    select f.id, f."flightNumber" fn, f."priceSource" src,
      to_char((f."departureTime" at time zone 'UTC') at time zone 'Africa/Lagos', 'YYYY-MM-DD') dep_day
    from "Flight" f where f.status = 'scheduled' and f."departureTime" > (now() at time zone 'UTC')
      and (f."priceSource" is null or f."priceSource" = 'google')`;
  const updates = rows.map((r) => [r.id, fares.get(`${r.fn}|${r.dep_day}`)]).filter(([, v]) => v);
  if (!dry) for (const [id, v] of updates) await sql`update "Flight" set price = ${v.price}, "priceSource" = 'google', "priceCheckedAt" = ${v.at} where id = ${id}`;
  return { cachedFares: fares.size, matched: updates.length };
}

// CLI
if (import.meta.url === `file://${process.argv[1]}`) {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { neon } = await import('@neondatabase/serverless');
  if (!process.env.DATABASE_URL) {
    const envFile = path.join(path.dirname(new URL(import.meta.url).pathname), '..', '.env.local');
    for (const l of fs.readFileSync(envFile, 'utf8').split('\n')) { const m = l.match(/^DATABASE_URL=["']?(.*?)["']?\s*$/); if (m) process.env.DATABASE_URL = m[1]; }
  }
  const sql = neon(process.env.DATABASE_URL);
  const dry = process.argv.includes('--dry-run');
  console.log(JSON.stringify({ dry, enuguAir: await syncEnuguFares({ sql, dry, log: console.error }), google: await syncGoogleFares({ sql, dry }) }, null, 1));
}
