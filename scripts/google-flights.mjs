// Google Flights -> our Flight table (run daily by nflightz-updater.mjs).
//
// 1. Searches 5 popular routes (rotating) for 3 days ahead via SerpApi and stores the answers in
//    LiveSearchCache under the same keys as the site's live search, so visitors reuse them.
// 2. For every recent cached answer (including visitors' searches), stores Google's real flights in
//    place of the generated ones for the same airline, route and date. Airlines with their own
//    timetable (Enugu Air, Ibom Air) keep their rows; matching flights only get the fare.
// 3. Drops Google fares older than MAX_AGE_DAYS.
//
// Rows stored here have ids starting "gf_": the updater doesn't top those routes up with generated
// flights, and the site shows their fares but never sells them (only "airline" fares are bookable).
//
// OFF unless GOOGLE_FLIGHTS_SYNC=on (.env.local): turn it on only once the show-only code is live,
// because older deployments let people book at a stored Google fare.
import { createHash } from 'node:crypto';
import { retryingFetch } from './db.mjs';

export const MAX_AGE_DAYS = 7;
const DAYS_AHEAD = 3;
const SEARCHES_PER_DAY = 5;
const KEEP_FOR_VISITORS = 50; // free plan = 250 searches/month
// Same list as POPULAR in src/app/page.tsx
const ROUTES = ['LOS-ABV', 'ABV-LOS', 'LOS-PHC', 'LOS-ENU', 'ABV-PHC', 'LOS-QOW', 'KAN-ABV', 'LOS-QUO'];
const TIMETABLE = new Set(['EE', 'QI']);
const IATA_ALIASES = { UN: 'U5', R4: 'RN' }; // Google's code -> our Airline.iata (United Nigeria, Rano Air)
const NAME_ALIASES = { valuejet: 'ValueJet', 'aero nigeria': 'Aero Contractors' }; // as in serpapi.ts

// Repeating an identical search is free: SerpApi serves it from its own cache for an hour.
const get = async (label, url, timeoutMs = 20000) => (await retryingFetch({ label, timeoutMs, delays: [2000, 5000] })(url)).json();

const addDays = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
const lagosIso = (t) => new Date(`${t.replace(' ', 'T')}:00+01:00`).toISOString();
const ourIata = (code) => IATA_ALIASES[code] ?? code;

/** Today's route-dates to search: rotates through ROUTES. */
export function plannedSearches(today) {
  const start = (Date.parse(today) / 864e5) * SEARCHES_PER_DAY;
  return Array.from({ length: SEARCHES_PER_DAY }, (_, k) => ({ route: ROUTES[(start + k) % ROUTES.length], date: addDays(today, DAYS_AHEAD) }));
}

/** SerpApi answer -> the LiveFlight shape the site caches. Keep in sync with src/lib/flight-providers/serpapi.ts. */
export function toLiveFlights(data, rate) {
  const url = data.search_metadata?.google_flights_url ?? null;
  return [...(data.best_flights ?? []), ...(data.other_flights ?? [])].filter((it) => it.flights.length === 1).map((it) => {
    const s = it.flights[0];
    const flightNumber = s.flight_number.replace(/\s+/g, '');
    return {
      id: `serpapi-${flightNumber}-${s.departure_airport.time.replace(/\D/g, '')}`, flightNumber,
      airline: { iata: s.flight_number.split(' ')[0] || flightNumber.slice(0, 2), name: NAME_ALIASES[s.airline.trim().toLowerCase()] ?? s.airline, logo: s.airline_logo ?? null },
      origin: { code: s.departure_airport.id, name: s.departure_airport.name },
      destination: { code: s.arrival_airport.id, name: s.arrival_airport.name },
      departureTime: lagosIso(s.departure_airport.time), arrivalTime: lagosIso(s.arrival_airport.time), duration: s.duration,
      price: typeof it.price === 'number' ? Math.round((it.price * rate) / 100) * 100 : null, priceUsd: it.price ?? null,
      currency: 'NGN', availableSeats: null, aircraft: s.airplane ?? null, source: 'serpapi', bookable: false, bookingUrl: url,
    };
  });
}

async function searchPopular({ sql, today, apiKey }) {
  if (!apiKey) return { note: 'SERPAPI_KEY not set; no new searches' };
  const account = await get('SerpApi account', `https://serpapi.com/account?api_key=${apiKey}`);
  const left = account.total_searches_left;
  if (typeof left !== 'number') throw new Error(`SerpApi account check failed: ${account.error ?? 'no quota in answer'}`);
  const n = Math.min(SEARCHES_PER_DAY, Math.max(0, left - KEEP_FOR_VISITORS));
  if (!n) return { searches: 0, note: `only ${left} searches left this month; kept for visitors` };
  const rate = await get('exchange rate', 'https://open.er-api.com/v6/latest/USD')
    .then((d) => Number(d?.rates?.NGN)).catch(() => 0);
  if (!(rate > 100)) throw new Error('USD to naira rate unavailable; no searches made');

  const out = { searches: 0, searchesLeft: left - n, found: {}, errors: [] };
  await Promise.all(plannedSearches(today).slice(0, n).map(async ({ route, date }) => {
    const [from, to] = route.split('-');
    try {
      const qs = new URLSearchParams({ engine: 'google_flights', departure_id: from, arrival_id: to, outbound_date: date, type: '2', stops: '1',
        adults: '1', currency: 'USD', gl: 'ng', hl: 'en', show_hidden: 'true', api_key: apiKey });
      out.searches++;
      const data = await get(`Google search ${route}`, `https://serpapi.com/search?${qs}`, 60000);
      if (data.error && !/no results|hasn't returned any results/i.test(data.error)) throw new Error(data.error);
      const flights = data.error ? [] : toLiveFlights(data, rate);
      await sql.query(`insert into "LiveSearchCache" (key, payload, "expiresAt", "createdAt")
        values ($1, $2::jsonb, (now() at time zone 'UTC') + interval '6 hours', now() at time zone 'UTC')
        on conflict (key) do update set payload = excluded.payload, "expiresAt" = excluded."expiresAt", "createdAt" = excluded."createdAt"`,
        [`serpapi:${route}:${date}`, JSON.stringify(flights)]);
      out.found[`${route} ${date}`] = flights.length;
    } catch (e) {
      out.errors.push(`${route} ${date}: ${e.message}`);
    }
  }));
  if (out.errors.length === n) throw new Error(`all ${n} Google searches failed (${out.errors[0]})`);
  return out;
}

/** Turn cached answers into rows to store and fares to copy. Pure, so it can be tested. */
export function planRows({ caches, airlines, routes, today, now = Date.now() }) {
  const store = new Map(), fares = [], unknown = new Set();
  for (const c of caches) { // oldest first: newer answers win
    const [, route, day] = c.key.split(':');
    const r = routes.get(route);
    if (!r || day < today) continue;
    for (const f of c.payload ?? []) {
      if (`${f.origin.code}-${f.destination.code}` !== route) continue; // another airport in the same city
      const iata = ourIata(f.airline.iata.toUpperCase());
      const airlineId = airlines.get(iata);
      if (!airlineId) { unknown.add(f.airline.name); continue; }
      if (Date.parse(f.departureTime) <= now) continue;
      const price = typeof f.price === 'number' && f.price > 0 ? f.price : null;
      if (TIMETABLE.has(iata)) { if (price) fares.push({ airlineId, fn: f.flightNumber, routeId: r.id, day, price, at: c.at }); continue; }
      const id = `gf_${createHash('sha1').update(`${f.flightNumber}|${route}|${day}`).digest('hex').slice(0, 24)}`;
      store.set(id, { id, fn: f.flightNumber, airlineId, r, day, dep: f.departureTime, arr: f.arrivalTime, dur: f.duration, price, aircraft: f.aircraft ?? null, at: c.at });
    }
  }
  return { store: [...store.values()], fares, unknown: [...unknown] };
}

export async function syncGoogleFlights({ sql, dry = false, today, enabled, apiKey }) {
  if (!enabled) return { note: 'off (set GOOGLE_FLIGHTS_SYNC=on in .env.local once the show-only code is deployed)' };
  let search;
  if (dry) search = { note: 'dry run: no searches made', planned: plannedSearches(today) };
  else try { search = await searchPopular({ sql, today, apiKey }); } catch (e) { search = { error: e.message }; }

  const [caches, airlineRows, routeRows] = await Promise.all([
    sql.query(`select key, payload, to_char("createdAt", 'YYYY-MM-DD HH24:MI:SS') at from "LiveSearchCache"
      where key like 'serpapi:%' and "createdAt" > (now() at time zone 'UTC') - make_interval(days => $1::int) order by "createdAt"`, [MAX_AGE_DAYS]),
    sql.query(`select id, iata from "Airline" where iata is not null`),
    sql.query(`select r.id, r."originId" o, r."destinationId" d, o.code || '-' || d.code route from "Route" r
      join "Airport" o on o.id = r."originId" join "Airport" d on d.id = r."destinationId"`),
  ]);
  const { store, fares, unknown } = planRows({ caches, today,
    airlines: new Map(airlineRows.map((a) => [a.iata, a.id])), routes: new Map(routeRows.map((r) => [r.route, r])) });

  const out = { search, recentAnswers: caches.length, stored: store.length, withFare: store.filter((s) => s.price).length, replaced: 0, timetableFares: 0, expired: 0, unknownAirlines: unknown };
  const groups = [...new Map(store.map((s) => [`${s.airlineId}|${s.r.id}|${s.day}`, s])).values()];
  const groupCols = [groups.map((g) => g.airlineId), groups.map((g) => g.r.id), groups.map((g) => g.day)];
  // Generated rows: this airline/route/Lagos date, not from Google, not booked.
  const generated = `"Flight" f using unnest($1::text[], $2::text[], $3::text[]) g(airline, route, day)
    where f."airlineId" = g.airline and f."routeId" = g.route and (f."departureTime" + interval '1 hour')::date = g.day::date
      and f.id not like 'gf\\_%' and not exists (select 1 from "BookingLeg" b where b."flightId" = f.id)`;
  if (dry) {
    if (groups.length) out.replaced = (await sql.query(`select count(*)::int n from ${generated.replace(' using ', ' cross join ')}`, groupCols))[0].n;
    return out;
  }

  if (store.length) {
    const c = (fn) => store.map(fn);
    // Real rows go in before the generated ones come out, so a route is never left empty.
    // price is required by the schema; without a fare priceSource stays null and it is never shown.
    await sql.query(`insert into "Flight" (id,"flightNumber","airlineId","routeId","originId","destinationId","departureTime","arrivalTime",duration,price,"priceSource","priceCheckedAt",currency,"availableSeats",aircraft,status)
      select id, fn, al, rt, o, d, dep::timestamptz at time zone 'UTC', arr::timestamptz at time zone 'UTC', dur, coalesce(pr, 120000),
        case when pr is not null then 'google' end, case when pr is not null then at::timestamp end, 'NGN', 200, ac, 'scheduled'
      from unnest($1::text[],$2::text[],$3::text[],$4::text[],$5::text[],$6::text[],$7::text[],$8::text[],$9::int[],$10::float8[],$11::text[],$12::text[])
        as t(id,fn,al,rt,o,d,dep,arr,dur,pr,ac,at)
      on conflict (id) do update set "departureTime" = excluded."departureTime", "arrivalTime" = excluded."arrivalTime", duration = excluded.duration,
        price = excluded.price, "priceSource" = excluded."priceSource", "priceCheckedAt" = excluded."priceCheckedAt", aircraft = excluded.aircraft`,
      [c((s) => s.id), c((s) => s.fn), c((s) => s.airlineId), c((s) => s.r.id), c((s) => s.r.o), c((s) => s.r.d), c((s) => s.dep), c((s) => s.arr), c((s) => s.dur), c((s) => s.price), c((s) => s.aircraft), c((s) => s.at)]);
    out.replaced = (await sql.query(`with x as (delete from ${generated} returning 1) select count(*)::int n from x`, groupCols))[0].n;
  }
  if (fares.length) {
    const c = (k) => fares.map((f) => f[k]);
    out.timetableFares = (await sql.query(`with v as (
        select distinct on (al, fn, rt, day) * from unnest($1::text[],$2::text[],$3::text[],$4::text[],$5::float8[],$6::text[]) t(al,fn,rt,day,pr,at) order by al, fn, rt, day, at desc
      ), x as (update "Flight" f set price = v.pr, "priceSource" = 'google', "priceCheckedAt" = v.at::timestamp from v
        where f."airlineId" = v.al and f."flightNumber" = v.fn and f."routeId" = v.rt and (f."departureTime" + interval '1 hour')::date = v.day::date
          and f."priceSource" is distinct from 'airline' returning 1) select count(*)::int n from x`,
      [c('airlineId'), c('fn'), c('routeId'), c('day'), c('price'), c('at')]))[0].n;
  }
  out.expired = (await sql.query(`with x as (update "Flight" set "priceSource" = null, "priceCheckedAt" = null where "priceSource" = 'google'
      and ("priceCheckedAt" is null or "priceCheckedAt" < (now() at time zone 'UTC') - make_interval(days => $1::int)) returning 1) select count(*)::int n from x`, [MAX_AGE_DAYS]))[0].n;
  if (search.error) out.error = search.error; // cached answers were still stored; report the failed searches
  return out;
}
