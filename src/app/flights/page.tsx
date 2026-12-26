"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import DayFlights from "@/components/DayFlights";
import { Fare } from "@/components/Fare";
import HandOff from "@/components/HandOff";
import { Hem, PLANE } from "@/components/Logo";
import SiteFooter from "@/components/SiteFooter";
import TripPlan from "@/components/TripPlan";
import TripSearch from "@/components/TripSearch";
import { count } from "@/lib/count";
import { normNumber } from "@/lib/flight-number";
import { dealsFor, type Deal } from "@/lib/deals";
import { cityName } from "@/lib/nigeria";
import { keepPicks, pickedFlight, readPicks, withPicks, type Picks } from "@/lib/picks";
import { searchLeg, type Flight, type LegResult } from "@/lib/search";
import { shownFare } from "@/lib/fares";
import { addDays, dayLabel, lagosToday, legsOf, lagosDay, longDay, parseQuery, queryToUrl, withLegDate, type Query } from "@/lib/trip";

export default function FlightsPage() {
  return <Suspense fallback={<main className="nf"><div className="dyed" style={{ minHeight: 200 }} /></main>}><Flights /></Suspense>;
}

const blank = (sp: URLSearchParams): Query => ({
  trip: "oneway", from: (sp.get("from") || "LOS").toUpperCase(), to: (sp.get("to") || "ABV").toUpperCase(), depart: addDays(lagosToday(), 1), ret: "", pax: 1, legs: [],
});

function Flights() {
  const router = useRouter();
  const sp = useSearchParams(), url = sp.toString();
  const today = lagosToday();
  // The address bar is the single source of truth, so Back and shared links just work.
  const query = useMemo(() => parseQuery(new URLSearchParams(url)), [url]);
  const search = query ? queryToUrl(query) : "";
  const legs = useMemo(() => (query ? legsOf(query) : []), [query]);

  const [tries, setTries] = useState(0);
  const [found, setFound] = useState<{ key: string; legs: Record<number, LegResult> } | null>(null);
  const [active, setActive] = useState(0);
  const [draft, setDraft] = useState<Query | null>(null); // open search form
  const [booking, setBooking] = useState<{ flight: Flight; leg: number } | null>(null);
  const plan = useRef<HTMLElement>(null);
  const [deals, setDeals] = useState<Deal[]>([]);
  const counted = useRef<string[]>([]); // flights already in our search totals
  const key = `${search}#${tries}`;
  const results = found?.key === key ? found.legs : null;
  const at = Math.min(active, Math.max(legs.length - 1, 0)), leg = legs[at], result = results?.[at];

  const picks = useMemo(() => readPicks(new URLSearchParams(url), legs.length), [url, legs]);
  const chosen = legs.map((_, i) => pickedFlight(results?.[i]?.flights, picks[i]));
  const setPicks = (next: Picks) => window.history.replaceState(null, "", withPicks(`/flights?${url}`, next));
  const openLeg = (i: number) => { setActive(i); plan.current?.focus({ preventScroll: true }); scrollTo({ top: 0 }); };
  const choose = (f: Flight) => {
    setPicks(picks.map((p, i) => (i === at ? normNumber(f.flightNumber) : p)));
    const open = legs.map((_, i) => i).filter((i) => i !== at && !chosen[i]);
    openLeg(open.find((i) => i > at) ?? open[0] ?? at);
  };

  useEffect(() => {
    if (!search) return;
    const stop = new AbortController();
    const q = parseQuery(new URLSearchParams(search.split("?")[1]))!;
    // Count each route and day once: not again on "Try again", or when only another flight in the trip changes.
    const now = legsOf(q).filter((l) => l.date >= lagosToday()), id = (l: { from: string; to: string; date: string }) => `${l.from}-${l.to}:${l.date}`;
    for (const l of now) if (!counted.current.includes(id(l))) count({ kind: "search", from: l.from, to: l.to });
    counted.current = now.map(id);
    // Each flight's results show as soon as they arrive; a slow leg doesn't hold up the others.
    legsOf(q).forEach(async (l, i) => {
      const show = (res: LegResult) => { if (!stop.signal.aborted) setFound((was) => ({ key, legs: { ...(was?.key === key ? was.legs : {}), [i]: res } })); };
      try {
        show(l.date < lagosToday() ? { flights: [], live: true, failed: false } : await searchLeg(l, q.pax, stop.signal, show));
      } catch { /* search replaced by a newer one */ }
    });
    return () => stop.abort();
  }, [key, search]);

  // Deals are an extra: they load on their own, and a failure just means no labels.
  useEffect(() => {
    const stop = new AbortController();
    fetch("/api/deals", { signal: stop.signal }).then((r) => (r.ok ? r.json() : [])).then((d) => setDeals(Array.isArray(d) ? d : []), () => {});
    return () => stop.abort();
  }, []);
  const dealsOn = (f: Flight) => dealsFor(deals, { airline: f.airline, from: f.origin.code, to: f.destination.code, date: lagosDay(f.departureTime) }, today);

  const go = (q: Query, keepLeg = false) => {
    setDraft(null); setBooking(null);
    if (!keepLeg) setActive(0);
    router.push(withPicks(queryToUrl(q), keepPicks(legs, picks, legsOf(q))), { scroll: false });
  };
  const moveTo = (date: string) => query && go(withLegDate(query, at, date), true);

  const form = draft ?? (query ? null : blank(new URLSearchParams(url)));
  const after = booking ? chosen.findIndex((f, i) => i > booking.leg && f) : -1;
  const nextLeg = after > 0 ? { label: `Next, book ${legs[after].label}`, go: () => setBooking({ flight: chosen[after]!, leg: after }) } : null;
  const cities = query ? (query.trip === "multistop" ? [query.legs[0].from, query.legs.at(-1)!.to] : [query.from, query.to]) : null;

  return (
    <main className="nf">
      <header className="dyed trip">
        <div className="nf-in">
          <div className="top">
            <div>
              {cities && query ? (
                <>
                  <h1>{cityName(cities[0])} <Hop /><span className="sr-only">to</span> {cityName(cities[1])}</h1>
                  <p>{query.trip === "multistop" ? `${legs.length} flights` : query.trip === "return" ? `${dayLabel(query.depart)} to ${dayLabel(query.ret)}, return` : longDay(query.depart)}, {query.pax} traveller{query.pax > 1 ? "s" : ""}</p>
                </>
              ) : <h1>Where are you flying?</h1>}
            </div>
            {query && !form && <button type="button" className="ghost" onClick={() => setDraft(query)}>Change search</button>}
          </div>
          {form && <TripSearch value={form} today={today} onChange={setDraft} onSearch={(q) => go(q)} />}
          {form && query && <button type="button" className="ghost" onClick={() => setDraft(null)}>Cancel</button>}
          {!form && legs.length > 1 && (
            <div className="legs" role="group" aria-label="Flights in this trip">
              {legs.map((l, i) => {
                const low = results?.[i]?.flights.map(shownFare).filter((x) => x !== null).sort((a, b) => a.price - b.price)[0];
                return (
                  <button key={i} type="button" aria-pressed={i === at} onClick={() => setActive(i)}>
                    <b>{l.label}</b><span className="num">{dayLabel(l.date)}{low && <>, from <Fare price={low.price} confirmed={low.confirmed} /></>}</span>
                  </button>
                );
              })}
            </div>
          )}
          {!form && leg && <DayStrip date={leg.date} first={at > 0 && legs[at - 1].date > today ? legs[at - 1].date : today} onPick={moveTo} />}
        </div>
        <Hem onPage />
      </header>

      {legs.length > 1 && (
        <div className="nf-in">
          <TripPlan ref={plan} legs={legs} picks={picks} flights={chosen} loading={legs.map((_, i) => !results?.[i] || !!results[i].pending)} at={at} pax={query!.pax}
            onOpen={openLeg} onDrop={(i) => { setPicks(picks.map((p, j) => (j === i ? null : p))); openLeg(i); }} onBook={(i) => setBooking({ flight: chosen[i]!, leg: i })} />
        </div>
      )}
      {leg && (
        <div className="nf-in" key={`${key}#${at}`}>
          {!result ? <Waiting />
            : leg.date < today ? <Empty title="That day has passed" body="Pick today or a later day." action="See today's flights" onAction={() => moveTo(today)} />
            : result.failed ? <Empty title="We couldn't load flights" body="Something went wrong on our side. Your search is still here." action="Try again" onAction={() => setTries(tries + 1)} />
            : result.unsure ? <Empty title="We couldn't check that day" body={`Google Flights or the airlines' sites didn't answer, so there may be flights from ${cityName(leg.from)} to ${cityName(leg.to)} we can't see.`} action="Try again" onAction={() => setTries(tries + 1)} />
            : !result.flights.length ? <Empty title="No nonstop flights that day" body={`We found nothing from ${cityName(leg.from)} to ${cityName(leg.to)} on ${longDay(leg.date)}.`} action={`Try ${dayLabel(addDays(leg.date, 1))}`} onAction={() => moveTo(addDays(leg.date, 1))} />
            : <DayFlights flights={result.flights} dealsOn={dealsOn} live={result.live} pending={!!result.pending} pax={query!.pax} start={at === 0 ? sp.get("flight") : null} choosing={legs.length > 1} chosen={chosen[at]?.id ?? null}
                onBook={legs.length > 1 ? choose : (f) => setBooking({ flight: f, leg: at })} />}
        </div>
      )}
      {booking && <HandOff key={booking.leg} flight={booking.flight} deals={dealsOn(booking.flight)} pax={query!.pax} next={nextLeg} onClose={() => setBooking(null)} />}
      <SiteFooter />
    </main>
  );
}

function Hop() {
  return (
    <svg viewBox="0 0 60 28" aria-hidden="true">
      <path d="M2 22Q30-4 58 22" fill="none" stroke="#ff4f2b" strokeWidth="4" strokeLinecap="round" strokeDasharray="1 8" />
      <path d={PLANE} fill="#fff" transform="translate(30 9) scale(.6)" />
    </svg>
  );
}

function DayStrip({ date, first, onPick }: { date: string; first: string; onPick: (d: string) => void }) {
  const start = date < addDays(first, 2) ? first : addDays(date, -2);
  return (
    <nav className="days num" aria-label="Change day">
      <button type="button" className="step" aria-label="Day before" disabled={date <= first} onClick={() => onPick(addDays(date, -1))}>‹</button>
      {[0, 1, 2, 3, 4].map((i) => addDays(start, i)).map((d) => (
        <button key={d} type="button" aria-current={d === date ? "date" : undefined} onClick={() => d !== date && onPick(d)}>
          <span>{dayLabel(d, { weekday: "short" })}</span><b>{dayLabel(d, { day: "numeric", month: "short" })}</b>
        </button>
      ))}
      <button type="button" className="step" aria-label="Day after" onClick={() => onPick(addDays(date, 1))}>›</button>
    </nav>
  );
}

function Waiting() {
  const path = "M20 96Q210-40 400 96";
  return (
    <div className="wait" role="status">
      <svg viewBox="0 0 420 116" aria-hidden="true">
        <path d={path} fill="none" stroke="var(--link)" strokeWidth="4" strokeDasharray="1 12" strokeLinecap="round" />
        <circle cx="20" cy="96" r="8" fill="var(--pepper)" /><circle cx="400" cy="96" r="7" fill="none" stroke="var(--pepper)" strokeWidth="5" />
        <g className="plane" fill="var(--pepper)"><animateMotion dur="2.6s" repeatCount="indefinite" rotate="auto" path={path} /><path d={PLANE} transform="scale(1.3)" /></g>
      </svg>
      <p>Checking Google Flights and the airlines&apos; own sites. This can take a few seconds.</p>
      <div className="ghosts" aria-hidden="true"><i /><i /><i /></div>
    </div>
  );
}

function Empty({ title, body, action, onAction }: { title: string; body: string; action: string; onAction: () => void }) {
  return (
    <div className="empty">
      <svg viewBox="0 0 200 110" aria-hidden="true"><path d="M10 92C50 10 150 10 190 92" fill="none" stroke="var(--link)" strokeWidth="4" strokeDasharray="2 11" strokeLinecap="round" /><circle cx="10" cy="92" r="8" fill="var(--pepper)" /><circle cx="190" cy="92" r="8" fill="none" stroke="var(--pepper)" strokeWidth="5" /></svg>
      <h2>{title}</h2><p>{body}</p>
      <button type="button" className="bk" onClick={onAction}>{action}</button>
    </div>
  );
}
