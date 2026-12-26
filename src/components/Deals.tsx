"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import AirlineLogo from "@/components/AirlineLogo";
import { useToday } from "@/components/useToday";
import { count } from "@/lib/count";
import { bookBy, dealOpen, routeNames, travelDates, type Deal } from "@/lib/deals";
import { shortName } from "@/lib/search";
import { addDays, queryToUrl } from "@/lib/trip";

const seen = new Set<string>(); // counted once per page load and route, however often it scrolls past

/** Counts a deal as seen once it's really on screen. `route` is "" on the home page. */
function useSeen<T extends HTMLElement>(deal: string, route: string) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const key = `${deal} ${route}`;
    if (!ref.current || seen.has(key)) return;
    const eye = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      eye.disconnect();
      if (!seen.has(key)) { seen.add(key); count({ kind: "deal_view", deal, route }); }
    }, { threshold: 0.6 });
    eye.observe(ref.current);
    return () => eye.disconnect();
  }, [deal, route]);
  return ref;
}

/** One line on a flight: that there's an offer, never a worked-out price. */
export function DealLabel({ deals, route }: { deals: Deal[]; route: string }) {
  const [d] = deals, ref = useSeen<HTMLSpanElement>(d.id, route);
  return <span className="off" ref={ref}><b>Deal</b> {d.title}{deals.length > 1 && `, and ${deals.length - 1} more`}</span>;
}

export function CopyCode({ deal, route }: { deal: Deal; route: string }) {
  const [done, setDone] = useState<"" | "yes" | "no">("");
  if (!deal.code) return null;
  const code = deal.code;
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); } catch { setDone("no"); return; }
    setDone("yes");
    count({ kind: "deal_copy", deal: deal.id, route });
  };
  return (
    <div className="code">
      <span><small>Promo code</small> <b>{code}</b></span>
      <button type="button" className="bk quiet" onClick={copy} aria-label={`Copy code ${code}`}>{done === "yes" ? "Copied" : "Copy code"}</button>
      <span className={done === "no" ? "meta" : "sr-only"} role="status">{done === "yes" ? "Code copied" : done === "no" ? "Your browser blocked copying. Press and hold the code to copy it." : ""}</span>
    </div>
  );
}

/** A deal in the last step before the airline's site. */
export function DealTerms({ deal: d, route }: { deal: Deal; route: string }) {
  return (
    <section className="terms">
      <h3>{d.title}</h3>
      <p>{d.conditions} Book by {bookBy(d)}.</p>
      <CopyCode deal={d} route={route} />
      <a className="textlink" href={d.url} target="_blank" rel="noopener noreferrer">Read the airline&apos;s announcement</a>
    </section>
  );
}

export default function HomeDeals({ deals, renderedOn }: { deals: Deal[]; renderedOn: string }) {
  const today = useToday(renderedOn);
  const open = deals.filter((d) => dealOpen(d, today)); // the page can outlive a deal by up to an hour
  if (!open.length) return null;
  return (
    <section className="sect deals" id="deals">
      <div className="nf-in">
        <div className="head">
          <h2>Airline deals</h2>
          <p>Offers the airlines are running themselves. Any discount is applied on the airline&apos;s site. We never take it off the fares we show.</p>
        </div>
        <ul>{open.slice(0, 6).map((d) => <li key={d.id}><DealCard deal={d} today={today} /></li>)}</ul>
      </div>
    </section>
  );
}

function DealCard({ deal: d, today }: { deal: Deal; today: string }) {
  const ref = useSeen<HTMLElement>(d.id, "");
  const names = routeNames(d.routes), name = shortName(d.airline.name);
  const [from, to] = d.routes[0]?.split("-") ?? [];
  // The first day someone could fly on it: tomorrow, unless the offer starts later or ends today.
  const next = addDays(today, 1), start = d.flyFrom && d.flyFrom > next ? d.flyFrom : next, date = d.flyTo && d.flyTo < start ? d.flyTo : start;
  const opened = () => count({ kind: "deal_click", deal: d.id, route: "" });
  return (
    <article className="dc" ref={ref}>
      <div className="stub"><div className="tile"><AirlineLogo logo={d.airline.logo} name={d.airline.name} code={d.airline.iata} className="h-full max-h-11 w-full" /></div></div>
      <div className="say">
        <p className="meta">{d.airline.name}</p>
        <h3>{d.title}</h3>
        <dl className="num">
          <div><dt>Routes</dt><dd>{names.length ? `${names.slice(0, 2).join("; ")}${names.length > 2 ? `; and ${names.length - 2} more` : ""}` : `All ${name} routes`}</dd></div>
          <div><dt>Travel</dt><dd>{travelDates(d)}</dd></div>
          <div><dt>Book by</dt><dd>{bookBy(d)}</dd></div>
        </dl>
        <p className="meta">{d.conditions}</p>
        <CopyCode deal={d} route="" />
        <p className="go2">
          {from && <Link className="bk" href={queryToUrl({ trip: "oneway", from, to, depart: date, ret: "", pax: 1, legs: [] })}>See flights</Link>}
          <a className="textlink" href={d.url} target="_blank" rel="noopener noreferrer" onClick={opened} onAuxClick={(e) => { if (e.button === 1) opened(); }}>Offer details from {name}</a>
        </p>
      </div>
    </article>
  );
}
