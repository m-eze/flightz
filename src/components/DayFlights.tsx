"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import AirlineLogo from "@/components/AirlineLogo";
import DayChart from "@/components/DayChart";
import { DealLabel } from "@/components/Deals";
import { FareMark } from "@/components/Fare";
import type { Deal } from "@/lib/deals";
import { shownFare, type ShownFare } from "@/lib/fares";
import { googleUrl, shortName, type Flight } from "@/lib/search";
import { cityName } from "@/lib/nigeria";
import { clock, dayLabel, hourOf, naira } from "@/lib/trip";
import { formatDuration } from "@/lib/utils";

type Part = "" | "morning" | "afternoon" | "evening";
type Sort = "price" | "time" | "length";
interface Row { f: Flight; fare: ShownFare; hour: number }

const PARTS: [Part, string][] = [["", "Any time"], ["morning", "Morning"], ["afternoon", "Afternoon"], ["evening", "Evening"]];
const partOf = (h: number): Part => (h < 12 ? "morning" : h < 17 ? "afternoon" : "evening");
const SORTS: Record<Sort, (a: Row, b: Row) => number> = {
  price: (a, b) => a.fare.price - b.fare.price || a.hour - b.hour,
  time: (a, b) => a.hour - b.hour,
  length: (a, b) => a.f.duration - b.f.duration || a.fare.price - b.fare.price,
};
const FIRST = 12; // tickets shown before "Show all"
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function DayFlights({ flights, dealsOn, live, pending, pax, start, choosing, chosen: mine, onBook }: {
  flights: Flight[]; dealsOn: (f: Flight) => Deal[]; live: boolean; pending: boolean; pax: number; start: string | null; choosing: boolean; chosen: string | null; onBook: (f: Flight) => void;
}) {
  const [part, setPart] = useState<Part>("");
  const [sure, setSure] = useState(false);
  const [airline, setAirline] = useState("");
  const [sort, setSort] = useState<Sort>("price");
  const [chosen, setChosen] = useState<string | null>(null);
  const started = flights.find((f) => f.flightNumber === start)?.id ?? null; // from a link; it may only arrive with Google's flights
  const picked = chosen ?? started;
  const [hover, setHover] = useState<string | null>(null);
  const [everything, setAll] = useState(false);
  const all = everything || !!started;

  const { rows, bare } = useMemo(() => {
    const rows: Row[] = [], bare: Flight[] = [];
    for (const f of flights) { const fare = shownFare(f); if (fare) rows.push({ f, fare, hour: hourOf(f.departureTime) }); else bare.push(f); }
    return { rows, bare: bare.sort((a, b) => a.departureTime.localeCompare(b.departureTime)) };
  }, [flights]);
  const cheapest = [...rows].sort(SORTS.price);
  const best = cheapest.find((r) => r.fare.confirmed) ?? null;
  const fits = (r: Row) => (!part || partOf(r.hour) === part) && (!sure || r.fare.confirmed) && (!airline || r.f.airline.name === airline);
  const list = rows.filter(fits).sort(SORTS[sort]);
  const estimate = cheapest.find((r) => !r.fare.confirmed);
  const shown = all ? list : list.slice(0, FIRST);
  const mixed = rows.some((r) => r.fare.confirmed) && rows.some((r) => !r.fare.confirmed);
  const names = [...new Set(rows.map((r) => r.f.airline.name))].sort();
  const reset = () => { setPart(""); setSure(false); setAirline(""); };

  // Bring a chosen flight into view once its ticket is on the page.
  useEffect(() => {
    if (picked) document.getElementById(`t-${picked}`)?.scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" });
  }, [picked]);
  const pick = (id: string) => {
    if (!list.some((r) => r.f.id === id)) reset();
    setAll(true);
    if (id === picked) document.getElementById(`t-${id}`)?.scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" });
    setChosen(id);
  };

  const hot = hover ?? picked, told = rows.find((r) => r.f.id === hot);
  const n = flights.length, count = `${n} flight${n === 1 ? "" : "s"}${pending ? " so far" : ""}`;
  const title = best ? `${count}. ${shortName(best.f.airline.name)} at ${clock(best.f.departureTime)} has the lowest confirmed fare.`
    : cheapest.length ? `${count}. The lowest estimate is ${naira(cheapest[0].fare.price)}.` : `${count}, but no fares yet.`;

  return (
    <>
      <section className="day">
        <h2>{title}</h2>
        {rows.length > 0 && (
          <p className="read">
            {told ? <><b>{clock(told.f.departureTime)} {shortName(told.f.airline.name)} {told.f.flightNumber}</b>, {told.fare.confirmed ? `${naira(told.fare.price)}${told.fare.cabin ? ` for a ${told.fare.cabin.toLowerCase()} seat` : ""} on the airline's site` : `${naira(told.fare.price)} on Google Flights`}.</>
              : mixed ? "Each dot is a flight. Filled dots are fares from the airline's own site; rings are Google estimates."
              : best ? "Each dot is a flight, at the fare on the airline's own site." : "Each ring is a flight, at a Google Flights estimate."}
          </p>
        )}
        {rows.length > 2 && (
          <DayChart hot={hot} onHover={setHover} onPick={pick} label={`${rows.length} flights by departure time and price, from ${naira(cheapest[0].fare.price)} to ${naira(cheapest.at(-1)!.fare.price)}. The same flights are listed below.`}
            dots={rows.map((r) => ({ id: r.f.id, hour: r.hour, price: r.fare.price, confirmed: r.fare.confirmed, dimmed: !fits(r) }))}
            best={best && { id: best.f.id, text: `${naira(best.fare.price)}, ${shortName(best.f.airline.name)}` }} />
        )}
        <p className={pending ? "more" : "sr-only"} role="status">{pending ? <><i aria-hidden="true" />Still checking for more flights and fares</> : "All flights loaded"}</p>
        {!live && !pending && <p className="note">We couldn&apos;t reach Google Flights or the airlines just now. Times below may be out of date, so check with the airline before you plan around them.</p>}
      </section>

      {rows.length > 0 && (
        <div className="tools" role="group" aria-label="Filter and sort">
          {PARTS.map(([k, label]) => <button key={k} type="button" className="chip" aria-pressed={part === k} onClick={() => setPart(k)}>{label}</button>)}
          {mixed && <button type="button" className="chip" aria-pressed={sure} onClick={() => setSure(!sure)}>Airline-confirmed fares</button>}
          <span className="end">
            <select className="chip" aria-label="Airline" value={airline} onChange={(e) => setAirline(e.target.value)}><option value="">All airlines</option>{names.map((a) => <option key={a}>{a}</option>)}</select>
            <select className="chip" aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as Sort)}><option value="price">Cheapest first</option><option value="time">Earliest first</option><option value="length">Shortest first</option></select>
          </span>
        </div>
      )}

      {rows.length > 0 && !list.length && <div className="empty"><h2>No flights match</h2><p>Try another time of day or airline.</p><button type="button" className="bk" onClick={reset}>Clear filters</button></div>}
      <ul className="tix">
        {shown.map((r) => (
          <li key={r.f.id}>
            <Ticket row={r} on={r.f.id === picked} choosing={choosing} mine={r.f.id === mine} pax={pax} deals={dealsOn(r.f)} onBook={() => onBook(r.f)}
              tag={r === best ? "Lowest confirmed" : r === estimate && (!best || r.fare.price < best.fare.price) ? "Lowest estimate" : null} />
          </li>
        ))}
      </ul>
      {list.length > shown.length && <button type="button" className="bk quiet all" onClick={() => setAll(true)}>Show all {list.length} flights</button>}

      {bare.length > 0 && (
        <details className="bare" open={!rows.length}>
          <summary>{bare.length} {rows.length ? "more " : ""}flight{bare.length > 1 ? "s" : ""} without a fare yet</summary>
          <ul>
            {bare.map((f) => (
              <li key={f.id}>
                <span><b className="num">{clock(f.departureTime)}</b> {f.airline.name} {f.flightNumber}{dealsOn(f).length > 0 && <DealLabel deals={dealsOn(f)} route={`${f.origin.code}-${f.destination.code}`} />}</span>
                <button type="button" className="bk quiet" onClick={() => onBook(f)} aria-pressed={choosing ? f.id === mine : undefined} aria-label={choosing ? `Choose ${f.flightNumber}` : `Check ${f.flightNumber} with ${f.airlineUrl ? "the airline" : "Google Flights"}`}>{choosing ? (f.id === mine ? "Chosen" : "Choose") : f.airlineUrl ? "Check with airline" : "Check on Google"}</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function Ticket({ row: { f, fare }, on, choosing, mine, tag, pax, deals, onBook }: { row: Row; on: boolean; choosing: boolean; mine: boolean; tag: string | null; pax: number; deals: Deal[]; onBook: () => void }) {
  const when = fare.checkedAt ? `checked ${dayLabel(fare.checkedAt.slice(0, 10), { day: "numeric", month: "short" })}` : "live";
  return (
    <article className={`tk${on || mine ? " on" : ""}`} id={`t-${f.id}`} aria-label={`${f.airline.name} ${f.flightNumber}, ${clock(f.departureTime)}`}>
      <div className="a">
        <div className="who">
          <div className="tile"><AirlineLogo logo={f.airline.logo} name={f.airline.name} code={f.airline.iata} className="h-full max-h-11 w-full" /></div>
          <p className="al">{shortName(f.airline.name)}, {f.flightNumber}</p>
        </div>
        <div className="tm num">
          <span><b>{clock(f.departureTime)}</b><small>{cityName(f.origin.code)}</small></span>
          <span className="way">{formatDuration(f.duration)}<i />Nonstop</span>
          <span><b>{clock(f.arrivalTime)}</b><small>{cityName(f.destination.code)}</small></span>
        </div>
      </div>
      <div className="b">
        <div>
          {tag && <span className="tag">{tag}</span>}
          <p className="pr num">{naira(fare.price)}</p>
          {fare.cabin && <p className="cabin">{fare.cabin} seat</p>}
          <p className="src">
            <FareMark confirmed={fare.confirmed} />{fare.confirmed ? `On ${shortName(f.airline.name)}'s site, ${when}` : fare.checkedAt ? `Google estimate, ${when}` : "Google estimate"}{pax > 1 && ", per person"}
            {fare.google != null && <><br /><a href={googleUrl(f)} target="_blank" rel="noopener noreferrer">Google shows {naira(fare.google)}</a></>}
          </p>
          {deals.length > 0 && <DealLabel deals={deals} route={`${f.origin.code}-${f.destination.code}`} />}
        </div>
        {choosing ? <button type="button" className={`bk${mine ? " quiet" : ""}`} aria-pressed={mine} onClick={onBook} aria-label={`Choose ${f.flightNumber}`}>{mine ? "Chosen" : "Choose"}</button>
          : f.bookable ? <Link className="bk" href={`/flights/${f.id}/book?pax=${pax}`}>Book</Link>
          : <button type="button" className="bk" onClick={onBook} aria-label={`Book ${f.flightNumber}`}>Book</button>}
      </div>
    </article>
  );
}
