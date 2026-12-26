import { ON_SITE_BOOKING } from "@/lib/booking";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { formatPrice } from "@/lib/utils";
import HomeSearch from "@/components/HomeSearch";
import AirlineLogo from "@/components/AirlineLogo";

// Rebuilt at most once an hour, so the numbers stay current without a DB hit per visit.
export const revalidate = 3600;

const POPULAR: [string, string][] = [
  ["LOS", "ABV"], ["ABV", "LOS"], ["LOS", "PHC"], ["LOS", "ENU"],
  ["ABV", "PHC"], ["LOS", "QOW"], ["KAN", "ABV"], ["LOS", "QUO"],
];

type Fare = { price: number; live: boolean };
type HomeData = {
  airlines: { name: string; logo: string | null; flights: number }[];
  airports: number;
  flights: number;
  cities: Record<string, string>;
  fares: Record<string, Fare>;
};

const lagosDate = (offsetDays = 0) =>
  new Date(Date.now() + 3600e3 + offsetDays * 864e5).toISOString().slice(0, 10);

async function getHomeData(): Promise<HomeData | null> {
  try {
    const today = lagosDate();
    const [airlines, counts, airports, dbFares, cache] = await Promise.all([
      prisma.$queryRaw<{ name: string; logo: string | null; flights: number }[]>`
        select a.name, a.logo, count(*)::int flights from "Flight" f join "Airline" a on a.id = f."airlineId"
        where f."departureTime" >= (now() at time zone 'UTC') group by a.name, a.logo order by flights desc`,
      prisma.$queryRaw<{ airports: number; flights: number }[]>`
        select count(distinct f."originId")::int airports, count(*)::int flights from "Flight" f where f."departureTime" >= (now() at time zone 'UTC')`,
      prisma.airport.findMany({ select: { code: true, city: true } }),
      prisma.$queryRaw<{ route: string; price: number }[]>`
        select o.code || '-' || d.code route, min(f.price)::int price from "Flight" f
        join "Airport" o on o.id = f."originId" join "Airport" d on d.id = f."destinationId"
        where f."departureTime" >= (now() at time zone 'UTC') and f."priceSource" is not null group by 1`,
      // Real Google Flights fares fetched in the last 7 days, for upcoming dates
      prisma.liveSearchCache.findMany({ where: { key: { startsWith: "serpapi:" }, createdAt: { gte: new Date(Date.now() - 7 * 864e5) } }, select: { key: true, payload: true } }),
    ]);

    const fares: Record<string, Fare> = {};
    for (const r of dbFares) fares[r.route] = { price: r.price, live: false };
    const live: Record<string, number> = {};
    for (const c of cache) {
      const [, route, date] = c.key.split(":");
      if (date < today || !Array.isArray(c.payload)) continue;
      for (const f of c.payload as { price?: number }[]) {
        if (typeof f.price === "number" && f.price > 0) live[route] = Math.min(live[route] ?? Infinity, f.price);
      }
    }
    for (const [route, price] of Object.entries(live)) fares[route] = { price, live: true };

    return {
      airlines,
      airports: counts[0]?.airports ?? 0,
      flights: counts[0]?.flights ?? 0,
      cities: Object.fromEntries(airports.map((a) => [a.code, a.city])),
      fares,
    };
  } catch (e) {
    console.error("home data", e);
    return null; // page still renders, just without numbers
  }
}

export default async function HomePage() {
  const data = await getHomeData();
  const tomorrow = lagosDate(1);
  const city = (c: string) => data?.cities[c] ?? c;

  return (
    <main className="min-h-dvh">
      {/* Hero */}
      <section className="bg-indigo-700 text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-12 sm:pt-14 sm:pb-16 grid gap-8">
          <div className="lg:flex lg:items-end lg:justify-between lg:gap-12">
            <div>
            <p className="text-sm font-medium text-indigo-200">Nigerian domestic flights</p>
            <h1 className="mt-2 text-3xl sm:text-5xl font-bold leading-tight text-balance max-w-2xl">
              Every domestic flight in Nigeria, in one search
            </h1>
            <p className="mt-4 text-base sm:text-lg text-indigo-100 text-pretty max-w-xl">
              Compare live fares, departure times and on-time records across Nigerian airlines, then book the flight that suits you.
            </p>
            </div>
            {data && (
              <dl className="mt-6 lg:mt-0 grid grid-cols-3 gap-6 shrink-0">
                <Stat value={data.airlines.length} label="airlines" />
                <Stat value={data.airports} label="airports" />
                <Stat value={data.flights.toLocaleString("en-NG")} label="upcoming flights" />
              </dl>
            )}
          </div>
          <HomeSearch />
        </div>
      </section>

      {/* Airlines */}
      {data && data.airlines.length > 0 && (
        <section className="bg-white border-b border-gray-100">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
            <p className="text-xs font-medium text-gray-500 mb-3">Airlines you can search</p>
            <ul className="flex flex-wrap gap-2">
              {data.airlines.map((a) => (
                <li key={a.name} className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white pl-1.5 pr-3 py-1.5">
                  <AirlineLogo logo={a.logo} name={a.name} className="h-7 w-14" />
                  <span className="text-sm text-gray-700">{a.name}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Popular routes */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <div className="flex flex-wrap items-end justify-between gap-2 mb-6">
          <h2 className="text-2xl font-bold text-balance">Popular routes</h2>
          <p className="text-xs text-gray-500">Lowest fare we&apos;ve seen for upcoming dates</p>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {POPULAR.map(([from, to]) => {
            const fare = data?.fares[`${from}-${to}`];
            return (
              <Link key={`${from}-${to}`} href={`/flights?trip=oneway&from=${from}&to=${to}&depart=${tomorrow}&pax=1`}
                className="group rounded-xl border border-gray-200 bg-white p-3 sm:p-4 hover:border-indigo-300 hover:shadow-sm transition">
                <p className="text-xs text-gray-500 tabular-nums">{from} → {to}</p>
                <p className="mt-1 text-sm sm:text-base font-semibold text-gray-900 text-balance">{city(from)} to {city(to)}</p>
                <p className="mt-2 sm:mt-3 text-sm text-gray-600">
                  {fare ? (
                    <>from <span className="font-semibold text-indigo-700 tabular-nums">{formatPrice(fare.price)}</span>
                      </>
                  ) : "See flights"}
                </p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* What you get */}
      <section className="bg-white border-y border-gray-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <h2 className="text-2xl font-bold text-balance mb-8">What you get with NFlightz</h2>
          <div className="grid gap-6 md:grid-cols-3">
            <Feature title="Live fares" body="Real fares only: from Google Flights (converted to naira) or the airline's own website. Where neither has a fare, we link you to the airline instead of guessing." />
            <Feature title="On-time records" body="See each airline's on-time percentage next to its flights, so you can weigh reliability against price." />
            <Feature title="Airlines others miss" body="We load timetables directly from airlines like Enugu Air that don't appear on the big search sites." />
          </div>
        </div>
      </section>

      {/* How booking works */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <h2 className="text-2xl font-bold text-balance mb-6">How booking works</h2>
        <ol className="grid gap-4 md:grid-cols-3">
          <Step n={1} title="Search" body="Pick your cities and date. One-way, return and multi-city trips are supported." />
          <Step n={2} title="Compare" body="Sort by price, departure time or duration, and filter by airline." />
          <Step n={3} title="Book" body="Go straight to the airline's own website to book and pay. NFlightz doesn't sell tickets." />
        </ol>
      </section>

      <footer className="border-t border-gray-200 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between text-sm text-gray-500">
          <p>NFlightz · Nigerian domestic flights</p>
          <nav className="flex gap-4">
            <Link href="/flights" className="hover:text-indigo-700">Search flights</Link>
            {ON_SITE_BOOKING && <Link href="/dashboard" className="hover:text-indigo-700">My bookings</Link>}
          </nav>
          <p className="text-xs text-gray-400 text-pretty">Fares in naira. Final price is set by the airline when you book.</p>
        </div>
      </footer>
    </main>
  );
}

function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <div>
      <dt className="sr-only">{label}</dt>
      <dd className="text-2xl font-bold tabular-nums">{value}</dd>
      <dd className="text-xs text-indigo-200">{label}</dd>
    </div>
  );
}

function Feature({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-xl border border-gray-200 p-5">
      <h3 className="font-semibold text-gray-900">{title}</h3>
      <p className="mt-2 text-sm text-gray-600 text-pretty">{body}</p>
    </div>
  );
}

function Step({ n, title, body }: { n: number; title: string; body: string }) {
  return (
    <li className="flex gap-4 rounded-xl bg-white border border-gray-200 p-5">
      <span className="size-8 shrink-0 rounded-full bg-indigo-700 text-white text-sm font-semibold flex items-center justify-center tabular-nums">{n}</span>
      <div>
        <h3 className="font-semibold text-gray-900">{title}</h3>
        <p className="mt-1 text-sm text-gray-600 text-pretty">{body}</p>
      </div>
    </li>
  );
}
