// Shared sync for airlines whose flights come from a real published timetable
// (Enugu Air via its Videcom report, Ibom Air via a template observed on Google Flights).
//
// schedules: [{ fn, from, to, dep:'HH:MM', arr:'HH:MM', days:Set<'Mon'..'Sun'>, stops?, start?:'YYYY-MM-DD', end? }]
// Times are Lagos local (UTC+1, no DST).
// Sync rule for the given dates (idempotent): insert missing flights (key = flight number +
// departure time), delete future flights of this airline not in the timetable unless booked,
// keep existing ones unchanged (stable prices).
import { randomUUID } from 'node:crypto';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

export async function syncTimetable({ sql, iata, schedules, dates, dry = false, priceFor, airportMap = {} }) {
  const q = (s, p = []) => sql.query(s, p);
  if (!schedules.length) throw new Error(`${iata}: timetable has 0 schedules; nothing modified`);
  const [airline] = await q(`select id from "Airline" where iata = $1`, [iata]);
  if (!airline) throw new Error(`Airline with iata ${iata} not found`);
  const airports = new Map((await q(`select id, code from "Airport"`)).map((a) => [a.code, a.id]));
  const routes = new Map((await q(`select id, "originId" o, "destinationId" d, distance from "Route"`)).map((r) => [`${r.o}|${r.d}`, r]));

  const want = new Map();
  const skipped = new Set();
  for (const s of schedules) {
    const o = airports.get(airportMap[s.from] ?? s.from), d = airports.get(airportMap[s.to] ?? s.to);
    if (!o || !d || s.stops) { skipped.add(`${s.from}-${s.to}`); continue; } // international or unknown airport
    for (const date of dates) {
      if ((s.start && date < s.start) || (s.end && date > s.end) || !s.days.has(DOW[new Date(date + 'T12:00:00Z').getUTCDay()])) continue;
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
          as t(id,fn,rt,o,d,dep,arr,dur,pr,seats)
        on conflict (id) do nothing`, [
        col(() => randomUUID()),
        col((v) => v.s.fn),
        col((v) => v.route?.id ?? null),
        col((v) => v.o),
        col((v) => v.d),
        col((v) => v.dep.toISOString()),
        col((v) => v.arr.toISOString()),
        col((v) => Math.round((v.arr - v.dep) / 60000)),
        col((v) => priceFor(v)),
        col(() => rnd(15, 150)),
        airline.id,
      ]);
    }
  }

  const routesServed = [...new Set([...want.values()].map((v) => `${v.s.from}-${v.s.to}`))].sort();
  return { dry, schedules: schedules.length, scheduled: want.size, inserted: toInsert.length, deleted: toDelete.length,
    keptBooked: stale.length - toDelete.length, routes: routesServed.length, routesServed, skippedRoutes: [...skipped].sort() };
}

export const nextDates = (today, days) => [...Array(days)].map((_, i) => new Date(Date.parse(today) + i * 864e5).toISOString().slice(0, 10));
