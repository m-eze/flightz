import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { dedupe, type LiveFlight } from "@/lib/flight-providers";
import { liveDeals } from "@/lib/deals-server";
import { databaseProvider } from "@/lib/flight-providers/database";
import { shownFare } from "@/lib/fares";
import { cityName } from "@/lib/nigeria";
import { addDays, clock, lagosToday, longDay, dayLabel } from "@/lib/trip";
import AirlineLogo from "@/components/AirlineLogo";
import { Fare, FareKey } from "@/components/Fare";
import HomeDeals from "@/components/Deals";
import FlightBoard, { type BoardRow } from "@/components/FlightBoard";
import HomeHero, { type RouteFare } from "@/components/HomeHero";
import { Hem } from "@/components/Logo";
import SiteFooter from "@/components/SiteFooter";

// Rebuilt at most once an hour, so the numbers stay current without a DB hit per visit.
export const revalidate = 3600;

const POPULAR: [string, string][] = [
  ["LOS", "ABV"], ["ABV", "LOS"], ["LOS", "PHC"], ["LOS", "ENU"],
  ["ABV", "PHC"], ["LOS", "QOW"], ["KAN", "ABV"], ["LOS", "QUO"],
];
// The airlines a search covers, by our airline code: from Google Flights, their own sites or their timetable.
const SEARCHED = ["P4", "W3", "QI", "U5", "VK", "Q9", "N2", "VM", "RN", "EE"];
const BOARD: [string, string] = ["LOS", "ABV"];

type HomeData = {
  airlines: { name: string; logo: string | null }[];
  fares: Record<string, RouteFare>;
  board: { date: string; rows: BoardRow[] } | null;
};

const searchUrl = (from: string, to: string, date: string) => `/flights?trip=oneway&from=${from}&to=${to}&depart=${date}&pax=1`;

async function getHomeData(today: string): Promise<HomeData | null> {
  try {
    const [airlines, dbFares, cache] = await Promise.all([
      prisma.airline.findMany({ where: { iata: { in: SEARCHED } }, select: { name: true, logo: true, iata: true } }),
      // The cheapest stored fare on each route, with its day (Lagos time) and where it came from.
      prisma.$queryRaw<{ route: string; price: number; date: string; source: string }[]>`
        select distinct on (1) o.code || '-' || d.code route, f.price::int price,
          to_char(f."departureTime" + interval '1 hour', 'YYYY-MM-DD') date, f."priceSource" source
        from "Flight" f join "Airport" o on o.id = f."originId" join "Airport" d on d.id = f."destinationId"
        where f."departureTime" >= (now() at time zone 'UTC') and f."priceSource" is not null
        order by 1, f.price, f."departureTime"`,
      // Fares seen by live searches in the last 7 days
      prisma.liveSearchCache.findMany({
        where: { OR: [{ key: { startsWith: "serpapi:" } }, { key: { startsWith: "airlines:" } }], createdAt: { gte: new Date(Date.now() - 7 * 864e5) } },
        select: { key: true, payload: true },
      }),
    ]);

    // Same route and day from Google and the airlines' sites: merge into one list of flights.
    const days = new Map<string, LiveFlight[]>();
    for (const c of cache) {
      const [, route, date] = c.key.split(":");
      if (date < today || !Array.isArray(c.payload)) continue;
      const key = `${route}:${date}`;
      days.set(key, [...(days.get(key) ?? []), ...(c.payload as unknown as LiveFlight[])]);
    }

    const fares: Record<string, RouteFare> = {};
    const consider = (route: string, fare: RouteFare) => { if (!fares[route] || fare.price < fares[route].price) fares[route] = fare; };
    for (const r of dbFares) consider(r.route, { price: r.price, date: r.date, confirmed: r.source === "airline" });
    for (const [key, flights] of days) {
      const [route, date] = key.split(":");
      for (const f of dedupe(flights)) { const s = shownFare(f); if (s) consider(route, { price: s.price, date, confirmed: s.confirmed }); }
    }

    airlines.sort((a, b) => SEARCHED.indexOf(a.iata!) - SEARCHED.indexOf(b.iata!));
    return { airlines, fares, board: await getBoard(days, today) };
  } catch (e) {
    console.error("home data", e);
    return null; // page still renders, just without numbers
  }
}

/** First flights of the next day (from tomorrow) that has been checked on Google Flights. */
async function getBoard(days: Map<string, LiveFlight[]>, today: string): Promise<HomeData["board"]> {
  const [from, to] = BOARD, route = `${from}-${to}:`;
  const date = [...days].filter(([k, fs]) => k.startsWith(route) && k.slice(route.length) > today && fs.some((f) => f.source === "serpapi")).map(([k]) => k.slice(route.length)).sort()[0];
  if (!date) return null;
  const stored = (await databaseProvider.search({ from, to, depart: date, pax: 1 }, new AbortController().signal)).filter((f) => f.price != null);
  const rows = dedupe([...days.get(route + date)!, ...stored])
    .map((f) => ({ f, s: shownFare(f) }))
    .filter((x): x is { f: LiveFlight; s: NonNullable<ReturnType<typeof shownFare>> } => !!x.s)
    .sort((a, b) => a.f.departureTime.localeCompare(b.f.departureTime))
    .slice(0, 8)
    .map(({ f, s }) => ({
      no: f.flightNumber, airline: f.airline.name.replace(/\s+(Airways|Airlines|Contractors)$/i, ""), time: clock(f.departureTime),
      price: s.price, confirmed: s.confirmed, href: `${searchUrl(from, to, date)}&flight=${f.flightNumber}`,
    }));
  return rows.length >= 4 ? { date, rows } : null;
}

export default async function HomePage() {
  const today = lagosToday();
  const [data, deals] = await Promise.all([getHomeData(today), liveDeals()]);
  const bars = POPULAR.map(([from, to]) => ({ from, to, fare: data?.fares[`${from}-${to}`] })).filter((b): b is { from: string; to: string; fare: RouteFare } => !!b.fare).sort((a, b) => a.fare.price - b.fare.price);
  const top = Math.max(...bars.map((b) => b.fare.price), 1);
  const rest = POPULAR.filter(([from, to]) => !data?.fares[`${from}-${to}`]);

  return (
    <main className="nf">
      <header className="dyed">
        <HomeHero renderedOn={today} airlines={data?.airlines.length ?? 0} fares={data?.fares ?? {}} />
        <Hem onPage={!data?.board} />
      </header>

      {data?.board && (
        <section className="board" id="board">
          <div className="nf-in">
            <div className="head">
              <h2>{cityName(BOARD[0])} to {cityName(BOARD[1])}, first out</h2>
              <p>The earliest flights with a fare on {longDay(data.board.date)}. Tap one to see it with the rest of the day. <FareKey fares={data.board.rows} /></p>
            </div>
            <FlightBoard rows={data.board.rows} />
          </div>
        </section>
      )}

      <HomeDeals deals={deals} renderedOn={today} />

      <section className="sect" id="routes">
        <div className="nf-in">
          <div className="head">
            <h2>What a seat costs</h2>
            <p>The lowest one-way fare we&apos;ve found on each route for the days ahead. <FareKey fares={bars.map((b) => b.fare)} /></p>
          </div>
          <ul>
            {bars.map(({ from, to, fare }) => (
              <li key={from + to}>
                <Link className="bar" href={searchUrl(from, to, fare.date)}>
                  <span>{cityName(from)} to {cityName(to)}</span>
                  <span className="run"><em style={{ width: `${(fare.price / top) * 58}%` }} /><span className="num"><Fare {...fare} /> <small>{dayLabel(fare.date, { day: "numeric", month: "short" })}</small></span></span>
                </Link>
              </li>
            ))}
            {rest.map(([from, to]) => (
              <li key={from + to}><Link className="bar" href={searchUrl(from, to, addDays(today, 1))}><span>{cityName(from)} to {cityName(to)}</span><small>No fare yet. See flights</small></Link></li>
            ))}
          </ul>
        </div>
      </section>

      {data && data.airlines.length > 0 && (
        <section className="fly">
          <div className="nf-in">
            <h2>Airlines you can search</h2>
            <ul>{data.airlines.map((a) => <li key={a.name}><AirlineLogo logo={a.logo} name={a.name} className="h-8 w-16" />{a.name}</li>)}</ul>
          </div>
        </section>
      )}

      <section className="vow dyed">
        <div className="nf-in">
          <h2>We compare. The airline sells you the ticket.</h2>
          <div>
            <svg viewBox="0 0 230 120" aria-hidden="true"><path d="M8 20h134v80H8z" fill="#fff" /><path d="M142 20h80v80h-80z" fill="#ff4f2b" /><path d="M142 20v80" stroke="#251c9c" strokeWidth="3" strokeDasharray="4 7" /><circle cx="142" cy="20" r="9" fill="#251c9c" /><circle cx="142" cy="100" r="9" fill="#251c9c" /><path d="M26 44h60M26 60h92M26 76h40" stroke="#251c9c" strokeWidth="8" strokeLinecap="round" /><path d="M168 74V46l28 28V46M160 56h44M160 65h44" stroke="#1b0600" strokeWidth="5" fill="none" /></svg>
            <h3>Real fares only</h3>
            <p>Every price says where it came from. If we don&apos;t have one, we say so and link you to the airline.</p>
          </div>
          <div>
            <svg viewBox="0 0 230 120" aria-hidden="true"><circle cx="40" cy="60" r="28" fill="#fff" /><circle cx="115" cy="60" r="28" fill="#fff" /><circle cx="190" cy="60" r="28" fill="#ff4f2b" /><g fill="none" stroke="#251c9c" strokeWidth="5"><circle cx="40" cy="60" r="17" /><circle cx="40" cy="60" r="6" /><path d="M95 60h40M115 40v40M101 46l28 28M129 46l-28 28" /><path d="M174 60c10-22 22-22 32 0-10 22-22 22-32 0z" /></g></svg>
            <h3>Airlines others miss</h3>
            <p>Enugu Air doesn&apos;t appear on the big search sites. We load its timetable and fares directly.</p>
          </div>
          <div>
            <svg viewBox="0 0 230 120" aria-hidden="true"><path d="M20 26h120v72H20z" fill="#fff" /><path d="M20 26h120v16H20z" fill="#c9c5ff" /><path d="M36 58h52M36 74h70" stroke="#251c9c" strokeWidth="8" strokeLinecap="round" /><path d="M120 62h70m-22-24 24 24-24 24" stroke="#ff4f2b" strokeWidth="13" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <h3>No starting again</h3>
            <p>We open the airline&apos;s site on your route, and on your date where the airline allows it.</p>
          </div>
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}
