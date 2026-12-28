import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import AirlineLogo from "@/components/AirlineLogo";
import { Fare, FareKey } from "@/components/Fare";
import { Page } from "@/components/Page";
import RouteSearch from "@/components/RouteSearch";
import { cityName } from "@/lib/nigeria";
import { prisma } from "@/lib/prisma";
import { parseSlug, routePath, summarise } from "@/lib/route-pages";
import { storedRoutes } from "@/lib/stored-flights";
import { dayLabel, lagosToday, longDay, naira, queryToUrl } from "@/lib/trip";
import { formatDuration } from "@/lib/utils";

// Each page is built on its first visit, then rebuilt at most once an hour. If the database can't be
// reached the build throws, and visitors keep getting the last good copy.
export const revalidate = 3600;
export const generateStaticParams = () => [];

type Props = { params: Promise<{ slug: string }> };

const load = cache(async (slug: string) => {
  const pair = parseSlug(slug);
  if (!pair) return null;
  const [from, to] = pair;
  const [routes, airports, linked] = await Promise.all([
    storedRoutes({ from, to }),
    prisma.airport.findMany({ where: { code: { in: pair } }, select: { code: true, name: true } }),
    // Other routes that touch either city
    prisma.flight.findMany({
      where: { departureTime: { gte: new Date() }, status: "scheduled", OR: [{ origin: { code: { in: pair } } }, { destination: { code: { in: pair } } }] },
      distinct: ["originId", "destinationId"], select: { origin: { select: { code: true } }, destination: { select: { code: true } } },
    }),
  ]);
  return {
    from, to, about: summarise(routes.get(`${from}-${to}`) ?? []),
    airport: (code: string) => airports.find((a) => a.code === code)?.name ?? cityName(code),
    others: linked.map((r): [string, string] => [r.origin.code, r.destination.code]).filter(([a, b]) => !(a === from && b === to)),
  };
});

const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await load((await params).slug);
  if (!r) return { title: "Page not found | NFlightz" };
  const name = `${cityName(r.from)} to ${cityName(r.to)}`, url = routePath(r.from, r.to);
  const title = `${name} flights: fares and times | NFlightz`;
  // No prices here: search engines keep this text long after a fare has changed.
  const description = r.about
    ? `Compare flights from ${name} on ${listed(r.about.airlines.map((a) => a.name))}. See the lowest fare for each day, then book on the airline's own website.`
    : `Search flights from ${name}, then book on the airline's own website.`;
  return { title, description, alternates: { canonical: url }, openGraph: { title, description, url }, ...(!r.about && { robots: { index: false } }) };
}

export default async function RoutePage({ params }: Props) {
  const r = await load((await params).slug);
  if (!r) notFound();
  const { from, to, about, others } = r, a = cityName(from), b = cityName(to), today = lagosToday();
  const search = (date: string) => queryToUrl({ trip: "oneway", from, to, depart: date, ret: "", pax: 1, legs: [] });
  const low = about?.lowest, n = about?.airlines.length ?? 0;
  const back = others.find(([x, y]) => x === to && y === from), near = others.filter((o) => o !== back)
    .sort((x, y) => Number(y[0] === from) - Number(x[0] === from) || cityName(x[0]).localeCompare(cityName(y[0])) || cityName(x[1]).localeCompare(cityName(y[1])));

  return (
    <Page title={`${a} to ${b} flights`} top={<RouteSearch from={from} to={to} renderedOn={today} />}
      sub={!about ? "Pick a day to see who's flying." : <>{n === 1 ? `${about.airlines[0].name} flies` : `${n} airlines fly`} this route nonstop in <span className="num" style={{ whiteSpace: "nowrap" }}>{formatDuration(about.minutes)}</span>.{low && <> Lowest one-way fare we&apos;ve found: <b>{naira(low.price)}</b>{low.confirmed ? "" : " (Google estimate)"}, on {longDay(low.date)}.</>}</>}>
      {!about && <p className="note">We don&apos;t have flights stored for this route. Search a day above and we&apos;ll check Google Flights and the airlines&apos; own sites.</p>}

      {about && about.byDay.length > 0 && (
        <section>
          <h2>Lowest fare by day</h2>
          <p>The lowest one-way fare we&apos;ve found for each day. Tap a day to check every airline, since some fares only show up in a search. <FareKey fares={about.byDay} /></p>
          <ul className="month num">
            {about.byDay.slice(0, 28).map((d) => (
              <li key={d.date}><Link className={d.price === low?.price ? "low" : undefined} href={search(d.date)} prefetch={false}><span>{dayLabel(d.date)}</span><b><Fare {...d} /></b></Link></li>
            ))}
          </ul>
        </section>
      )}

      {about && (
        <section>
          <h2>Airlines from {a} to {b}</h2>
          <p>From the flights we&apos;ve stored. Other airlines may turn up when you search.</p>
          <div className="sheet fliers">
            <table>
              <thead><tr><th>Airline</th><th className="r">Lowest fare found</th></tr></thead>
              <tbody>
                {about.airlines.map((x) => (
                  <tr key={x.name}>
                    <td><span className="logo"><span className="tile"><AirlineLogo logo={x.logo} name={x.name} code={x.iata} className="h-full max-h-7 w-full" /></span>{x.name}</span></td>
                    <td className="r num">{x.lowest ? <><Fare {...x.lowest} /><br /><Link className="textlink" href={search(x.lowest.date)} prefetch={false}>{dayLabel(x.lowest.date)}</Link></> : <span className="meta">No fare yet</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section>
        <h2>Good to know</h2>
        <dl className="facts">
          <div><dt>Leaves from</dt><dd>{r.airport(from)} ({from})</dd></div>
          <div><dt>Lands at</dt><dd>{r.airport(to)} ({to})</dd></div>
          {about && <div><dt>Flight time</dt><dd>{formatDuration(about.minutes)}, nonstop</dd></div>}
          {about && <div><dt>Departures</dt><dd className="num">{about.first === about.last ? about.first : `Between ${about.first} and ${about.last}`}</dd></div>}
          <div><dt>Where you book</dt><dd>On the airline&apos;s own website</dd></div>
        </dl>
      </section>

      <section>
        <h2>More routes</h2>
        <ul className="ways">
          {[...(back ? [back] : []), ...near].slice(0, 9).map(([x, y]) => <li key={x + y}><Link href={routePath(x, y)}>{cityName(x)} to {cityName(y)}</Link></li>)}
        </ul>
        <p className="onward"><Link className="textlink" href="/routes">See all routes</Link></p>
      </section>
    </Page>
  );
}
