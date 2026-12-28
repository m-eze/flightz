import type { Metadata } from "next";
import Link from "next/link";
import { Fare, FareKey } from "@/components/Fare";
import { Page } from "@/components/Page";
import { cityName } from "@/lib/nigeria";
import { routePath, summarise } from "@/lib/route-pages";
import { storedRoutes } from "@/lib/stored-flights";

export const revalidate = 3600;

const title = "All flight routes in Nigeria | NFlightz", description = "Every domestic route in Nigeria we have flights for, with the airlines that fly it and the lowest fare we've found.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/routes" }, openGraph: { title, description, url: "/routes" } };

export default async function RoutesPage() {
  // If the database can't be reached this throws, and visitors keep getting the last good copy.
  const routes = [...await storedRoutes()].map(([key, flights]) => ({ pair: key.split("-") as [string, string], lowest: summarise(flights)!.lowest }));
  const cities = [...new Set(routes.map((r) => r.pair[0]))].map((code) => ({ code, routes: routes.filter((r) => r.pair[0] === code).sort((a, b) => cityName(a.pair[1]).localeCompare(cityName(b.pair[1]))) }))
    .sort((a, b) => b.routes.length - a.routes.length || cityName(a.code).localeCompare(cityName(b.code)));

  return (
    <Page title="Where you can fly in Nigeria" sub="Routes we have flights for, with the lowest one-way fare we've found on each.">
      <FareKey fares={routes.flatMap((r) => r.lowest ?? [])} />
      {cities.map((c) => (
        <section key={c.code}>
          <h2>From {cityName(c.code)}</h2>
          <ul className="ways">
            {c.routes.map(({ pair: [from, to], lowest }) => (
              <li key={to}><Link href={routePath(from, to)}><span>{cityName(from)} to {cityName(to)}</span>{lowest ? <span className="num"><Fare {...lowest} /></span> : <small>No fare yet</small>}</Link></li>
            ))}
          </ul>
        </section>
      ))}
      <p className="note">Going somewhere else? <Link className="textlink" href="/#search">Search any two cities</Link>. Airlines fly some routes we don&apos;t have stored.</p>
    </Page>
  );
}
