import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import type { LiveFlight } from "@/lib/flight-providers";
import { liveDeals } from "@/lib/deals-server";
import { summarise } from "@/lib/route-pages";
import { storedRoutes } from "@/lib/stored-flights";
import { shownFare } from "@/lib/fares";
import { cityName } from "@/lib/nigeria";
import { addDays, clock, lagosDay, lagosToday, longDay, dayLabel } from "@/lib/trip";
import AirlineLogo from "@/components/AirlineLogo";
import { Fare, FareKey } from "@/components/Fare";
import HomeDeals from "@/components/Deals";
import FlightBoard, { type BoardRow } from "@/components/FlightBoard";
import HomeHero, { type RouteFare } from "@/components/HomeHero";
import { Hem } from "@/components/Logo";
import SiteFooter from "@/components/SiteFooter";

// Rebuilt at most once an hour, so the numbers stay current without a DB hit per visit.
export const revalidate = 3600;
export const metadata: Metadata = { alternates: { canonical: "/" } };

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

async function getHomeData(): Promise<HomeData | null> {
  try {
    const [airlines, routes] = await Promise.all([
      prisma.airline.findMany({ where: { iata: { in: SEARCHED } }, select: { name: true, logo: true, iata: true } }),
      storedRoutes(),
    ]);
    const fares: Record<string, RouteFare> = {};
    for (const [route, flights] of routes) { const low = summarise(flights)?.lowest; if (low) fares[route] = low; }

    airlines.sort((a, b) => SEARCHED.indexOf(a.iata!) - SEARCHED.indexOf(b.iata!));
    return { airlines, fares, board: getBoard(routes.get(BOARD.join("-")) ?? []) };
  } catch (e) {
    console.error("home data", e);
    return null; // page still renders, just without numbers
  }
}

/** First flights of the next day (from tomorrow) that has been checked on Google Flights. */
function getBoard(flights: LiveFlight[]): HomeData["board"] {
  const [from, to] = BOARD, today = lagosToday(), day = (f: LiveFlight) => lagosDay(f.departureTime);
  const date = flights.filter((f) => day(f) > today && f.fares?.some((x) => x.source === "google")).map(day).sort()[0];
  if (!date) return null;
  const rows = flights.filter((f) => day(f) === date)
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
  const [data, deals] = await Promise.all([getHomeData(), liveDeals()]);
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
              <h2>Early flights from {cityName(BOARD[0])} to {cityName(BOARD[1])}</h2>
              <p>These leave on {longDay(data.board.date)}. Tap one for the details and the rest of that day&apos;s flights. <FareKey fares={data.board.rows} /></p>
            </div>
            <FlightBoard rows={data.board.rows} />
          </div>
        </section>
      )}

      <HomeDeals deals={deals} renderedOn={today} />

      <section className="sect" id="routes">
        <div className="nf-in">
          <div className="head">
            <h2>Cheapest fares we&apos;ve found</h2>
            <p>One way, for one person. Fares move a lot, so the price may have changed by the time you book. <FareKey fares={bars.map((b) => b.fare)} /></p>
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
              <li key={from + to}><Link className="bar" href={searchUrl(from, to, addDays(today, 1))}><span>{cityName(from)} to {cityName(to)}</span><small>No fare yet, see flights</small></Link></li>
            ))}
          </ul>
          <p className="onward"><Link className="textlink" href="/routes">See all routes</Link></p>
        </div>
      </section>

      {data && data.airlines.length > 0 && (
        <section className="fly">
          <div className="nf-in">
            <h2>Airlines we check</h2>
            <ul>{data.airlines.map((a) => <li key={a.name}><AirlineLogo logo={a.logo} name={a.name} className="h-8 w-16" />{a.name}</li>)}</ul>
          </div>
        </section>
      )}

      <section className="vow dyed">
        <div className="nf-in">
          <h2>We don&apos;t sell tickets</h2>
          <div>
            <svg viewBox="0 0 230 120" aria-hidden="true"><path d="M8 20h134v80H8z" fill="#fff" /><path d="M142 20h80v80h-80z" fill="#ff4f2b" /><path d="M142 20v80" stroke="#251c9c" strokeWidth="3" strokeDasharray="4 7" /><circle cx="142" cy="20" r="9" fill="#251c9c" /><circle cx="142" cy="100" r="9" fill="#251c9c" /><path d="M26 44h60M26 60h92M26 76h40" stroke="#251c9c" strokeWidth="8" strokeLinecap="round" /><path d="M168 74V46l28 28V46M160 56h44M160 65h44" stroke="#1b0600" strokeWidth="5" fill="none" /></svg>
            <h3>Where the prices come from</h3>
            <p>Some are from the airline&apos;s own site and some are Google Flights estimates. We mark each one so you can tell. <Link href="/about#prices">More about prices</Link></p>
          </div>
          <div>
            <svg viewBox="0 0 230 120" aria-hidden="true"><circle cx="40" cy="60" r="28" fill="#fff" /><circle cx="115" cy="60" r="28" fill="#fff" /><circle cx="190" cy="60" r="28" fill="#ff4f2b" /><g fill="none" stroke="#251c9c" strokeWidth="5"><circle cx="40" cy="60" r="17" /><circle cx="40" cy="60" r="6" /><path d="M95 60h40M115 40v40M101 46l28 28M129 46l-28 28" /><path d="M174 60c10-22 22-22 32 0-10 22-22 22-32 0z" /></g></svg>
            <h3>Enugu Air is here too</h3>
            <p>You won&apos;t find it on Google Flights, so we get its timetable and fares from the airline&apos;s own site.</p>
          </div>
          <div>
            <svg viewBox="0 0 230 120" aria-hidden="true"><path d="M20 26h120v72H20z" fill="#fff" /><path d="M20 26h120v16H20z" fill="#c9c5ff" /><path d="M36 58h52M36 74h70" stroke="#251c9c" strokeWidth="8" strokeLinecap="round" /><path d="M120 62h70m-22-24 24 24-24 24" stroke="#ff4f2b" strokeWidth="13" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <h3>When you press Book</h3>
            <p>We open the airline&apos;s site. Some let us fill in your route and date. On others you&apos;ll have to type them in again.</p>
          </div>
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}
