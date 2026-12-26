"use client";

import { useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { formatPrice, formatDuration, formatTime } from "@/lib/utils";
import AirlineLogo from "@/components/AirlineLogo";

// ---------- types ----------
interface Airline { id?: string | null; name: string; iata: string | null; logo: string | null }
interface Flight {
  id: string; flightNumber: string; airline: Airline;
  origin: { code: string; city?: string }; destination: { code: string; city?: string };
  departureTime: string; arrivalTime: string; duration: number;
  price: number | null; priceUsd?: number | null; currency: string; availableSeats: number | null; aircraft: string | null;
  source?: string; bookable?: boolean; bookingUrl?: string | null; airlineUrl?: string | null; airlineOpens?: "results" | "route" | "home";
  fareSource?: "airline" | "google" | null; fareCheckedAt?: string | null;
  fares?: { source: "google" | "airline"; price: number; priceUsd?: number | null; checkedAt?: string | null }[];
}
interface LegResult {
  key: string; title: string; from: string; to: string; date: string;
  flights: Flight[]; source: string; selected: string | null; error?: string;
}
interface MultiLeg { from: string; to: string; date: string }
type Trip = "oneway" | "return" | "multistop";
type Sort = "price" | "duration" | "departure";
type Daypart = "morning" | "afternoon" | "evening";
interface Query { trip: Trip; from: string; to: string; depart: string; ret: string; pax: number; legs: MultiLeg[] }
interface RouteStat { airlineId: string; airlineName: string; airlineLogo: string | null; stats: { onTimePercentage: number | null; avgDelayMinutes: number | null; cancellationRate: number | null } }

const AIRPORTS = [
  { code: "LOS", city: "Lagos" }, { code: "ABV", city: "Abuja" },
  { code: "KAN", city: "Kano" }, { code: "PHC", city: "Port Harcourt" },
  { code: "ENU", city: "Enugu" }, { code: "QUO", city: "Uyo" },
  { code: "CBQ", city: "Calabar" }, { code: "BNI", city: "Benin City" },
  { code: "QOW", city: "Owerri" }, { code: "ILR", city: "Ilorin" },
  { code: "IBA", city: "Ibadan" }, { code: "JOS", city: "Jos" },
  { code: "KAD", city: "Kaduna" }, { code: "AKR", city: "Akure" },
  { code: "ABB", city: "Asaba" }, { code: "MIU", city: "Maiduguri" },
  { code: "SKO", city: "Sokoto" }, { code: "YOL", city: "Yola" },
  { code: "QRW", city: "Warri" }, { code: "GMO", city: "Gombe" },
  { code: "BCU", city: "Bauchi" }, { code: "DKA", city: "Katsina" },
];
const CITY: Record<string, string> = Object.fromEntries(AIRPORTS.map((a) => [a.code, a.city]));
const city = (c: string) => CITY[c] ?? c;

// ---------- date helpers (all in Lagos time, UTC+1) ----------
const lagosToday = () => new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const dayLabel = (iso: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("en-NG", { timeZone: "UTC", ...opts });
const lagosHour = (isoTime: string) => (new Date(isoTime).getUTCHours() + 1) % 24;
const daypartOf = (f: Flight): Daypart => {
  const h = lagosHour(f.departureTime);
  return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
};
const DAYPARTS: { id: Daypart; label: string; hint: string }[] = [
  { id: "morning", label: "Morning", hint: "before 12:00" },
  { id: "afternoon", label: "Afternoon", hint: "12:00–17:00" },
  { id: "evening", label: "Evening", hint: "after 17:00" },
];

const isBookable = (f: Flight) => f.bookable !== false;
const airlineKey = (a: Airline) => a.id || a.name;
const googleUrl = (f: Flight) =>
  f.bookingUrl || `https://www.google.com/travel/flights?q=${encodeURIComponent(`${f.flightNumber} ${f.origin.code} to ${f.destination.code}`)}`;

// Flights without a fare sort after priced ones.
const byPrice = (a: Flight, b: Flight) => a.price == null ? (b.price == null ? 0 : 1) : b.price == null ? -1 : a.price - b.price;
const SORTERS: Record<Sort, (a: Flight, b: Flight) => number> = {
  price: byPrice,
  duration: (a, b) => a.duration - b.duration || byPrice(a, b),
  departure: (a, b) => a.departureTime.localeCompare(b.departureTime),
};

function parseQuery(sp: URLSearchParams): Query | null {
  const trip = (["oneway", "return", "multistop"].includes(sp.get("trip") || "") ? sp.get("trip") : "oneway") as Trip;
  const pax = Math.min(9, Math.max(1, parseInt(sp.get("pax") || "1") || 1));
  if (trip === "multistop") {
    const dates = (sp.get("dates") || "").split(",");
    const legs = (sp.get("legs") || "").split(",").filter(Boolean).map((l, i) => {
      const [from = "", to = ""] = l.toUpperCase().split("-");
      return { from, to, date: dates[i] || "" };
    });
    if (legs.filter((l) => l.from && l.to && l.date).length < 2) return null;
    return { trip, from: "", to: "", depart: "", ret: "", pax, legs };
  }
  const from = (sp.get("from") || "").toUpperCase(), to = (sp.get("to") || "").toUpperCase(), depart = sp.get("depart") || "";
  if (!from || !to || !depart) return null;
  return { trip, from, to, depart, ret: trip === "return" ? sp.get("return") || "" : "", pax, legs: [] };
}

function queryToUrl(q: Query) {
  const p = new URLSearchParams({ trip: q.trip, pax: String(q.pax) });
  if (q.trip === "multistop") {
    p.set("legs", q.legs.map((l) => `${l.from}-${l.to}`).join(","));
    p.set("dates", q.legs.map((l) => l.date).join(","));
  } else {
    p.set("from", q.from); p.set("to", q.to); p.set("depart", q.depart);
    if (q.trip === "return" && q.ret) p.set("return", q.ret);
  }
  return `/flights?${p}`;
}

async function searchLeg(from: string, to: string, depart: string, pax: number) {
  const res = await fetch(`/api/flights/search-live?${new URLSearchParams({ from, to, depart, pax: String(pax) })}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(data.error || "Search failed");
  return { flights: (data.flights || []) as Flight[], source: (data.source || "database") as string };
}

// ---------- page ----------
export default function FlightsPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <FlightsPageContent />
    </Suspense>
  );
}

function FlightsPageContent() {
  const router = useRouter();
  const today = lagosToday();

  // Draft form state (what's in the inputs) vs. the committed query (what results show).
  const [trip, setTrip] = useState<Trip>("oneway");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [depart, setDepart] = useState("");
  const [ret, setRet] = useState("");
  const [pax, setPax] = useState(1);
  const [legsDraft, setLegsDraft] = useState<MultiLeg[]>([{ from: "", to: "", date: "" }, { from: "", to: "", date: "" }]);
  const [query, setQuery] = useState<Query | null>(null);
  const [editing, setEditing] = useState(false);
  const [formError, setFormError] = useState("");

  const [legs, setLegs] = useState<LegResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [routeStats, setRouteStats] = useState<RouteStat[]>([]);
  const [airlineStats, setAirlineStats] = useState<Record<string, number>>({});

  // Client-side refinement: instant, and costs no extra searches.
  const [sort, setSort] = useState<Sort>("price");
  const [airlines, setAirlines] = useState<Set<string>>(new Set());
  const [dayparts, setDayparts] = useState<Set<Daypart>>(new Set());
  const [bookableOnly, setBookableOnly] = useState(false);

  const loadDraft = (q: Query) => {
    setTrip(q.trip); setPax(q.pax);
    if (q.trip === "multistop") setLegsDraft(q.legs);
    else { setFrom(q.from); setTo(q.to); setDepart(q.depart); setRet(q.ret); }
  };

  // Read the URL once on mount.
  useEffect(() => {
    const q = parseQuery(new URLSearchParams(window.location.search));
    if (q) { loadDraft(q); setQuery(q); }
    else {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("from")) setFrom(sp.get("from")!.toUpperCase());
      if (sp.get("to")) setTo(sp.get("to")!.toUpperCase());
      setEditing(true);
    }
  }, []);

  const runSearch = useCallback(async (q: Query) => {
    setLoading(true);
    setAirlines(new Set()); setDayparts(new Set()); setBookableOnly(false);
    const plan: Omit<LegResult, "flights" | "source" | "selected">[] =
      q.trip === "multistop"
        ? q.legs.map((l, i) => ({ key: `leg${i}`, title: `Flight ${i + 1}`, from: l.from, to: l.to, date: l.date }))
        : [
            { key: "out", title: q.trip === "return" ? "Choose your outbound flight" : "Choose your flight", from: q.from, to: q.to, date: q.depart },
            ...(q.trip === "return" && q.ret ? [{ key: "ret", title: "Choose your return flight", from: q.to, to: q.from, date: q.ret }] : []),
          ];
    const results = await Promise.all(plan.map(async (p): Promise<LegResult> => {
      if (p.date < lagosToday()) return { ...p, flights: [], source: "database", selected: null };
      try {
        const r = await searchLeg(p.from, p.to, p.date, q.pax);
        return { ...p, ...r, selected: null };
      } catch (e) {
        return { ...p, flights: [], source: "database", selected: null, error: e instanceof Error ? e.message : "Search failed" };
      }
    }));
    setLegs(results);
    setLoading(false);
  }, []);

  useEffect(() => { if (query) runSearch(query); }, [query, runSearch]);

  // Route reliability (one request per route) for the outbound route.
  useEffect(() => {
    if (!query || query.trip === "multistop") { setRouteStats([]); return; }
    let cancelled = false;
    fetch(`/api/flights/stats?from=${query.from}&to=${query.to}`)
      .then((r) => r.json())
      .then((d) => { if (!cancelled) setRouteStats(Array.isArray(d?.stats) ? d.stats : []); })
      .catch(() => { if (!cancelled) setRouteStats([]); });
    return () => { cancelled = true; };
  }, [query]);

  // Airline-wide on-time % for airlines without route stats: one request per airline, not per card.
  useEffect(() => {
    const have = new Set([...routeStats.map((s) => s.airlineId), ...Object.keys(airlineStats)]);
    const need = [...new Set(legs.flatMap((l) => l.flights).map((f) => f.airline.id).filter((id): id is string => !!id && !have.has(id)))];
    if (!need.length) return;
    let cancelled = false;
    Promise.all(need.map((id) => fetch(`/api/flights/stats?airlineId=${id}`).then((r) => r.json()).then((d) => [id, d?.stats?.onTimePercentage] as const).catch(() => [id, null] as const)))
      .then((rows) => {
        if (cancelled) return;
        setAirlineStats((prev) => {
          const next = { ...prev };
          for (const [id, pct] of rows) if (typeof pct === "number") next[id] = pct;
          return next;
        });
      });
    return () => { cancelled = true; };
  }, [legs, routeStats, airlineStats]);

  const onTime = useMemo(() => {
    const m: Record<string, number> = { ...airlineStats };
    for (const s of routeStats) if (s.stats.onTimePercentage != null) m[s.airlineId] = s.stats.onTimePercentage;
    return m;
  }, [routeStats, airlineStats]);

  const commit = (q: Query) => {
    setQuery(q);
    setEditing(false);
    router.replace(queryToUrl(q), { scroll: false });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    if (trip === "multistop") {
      const ls = legsDraft.filter((l) => l.from || l.to || l.date);
      if (ls.length < 2 || ls.some((l) => !l.from || !l.to || !l.date)) return setFormError("Fill in city and date for every flight (at least two).");
      if (ls.some((l) => l.from === l.to)) return setFormError("Each flight needs two different cities.");
      return commit({ trip, from: "", to: "", depart: "", ret: "", pax, legs: ls });
    }
    if (!from || !to || !depart) return setFormError("Choose where you're flying from, to, and when.");
    if (from === to) return setFormError("Departure and destination must be different.");
    if (trip === "return" && !ret) return setFormError("Choose a return date.");
    if (trip === "return" && ret < depart) return setFormError("Return date must be on or after the departure date.");
    commit({ trip, from, to, depart, ret: trip === "return" ? ret : "", pax, legs: [] });
  };

  const changeDate = (d: string) => {
    if (!query) return;
    const q = { ...query, depart: d, ret: query.ret && query.ret < d ? d : query.ret };
    loadDraft(q);
    commit(q);
  };

  // Facets come from the unfiltered results.
  const allFlights = legs.flatMap((l) => l.flights);
  const airlineFacets = useMemo(() => {
    const m = new Map<string, { key: string; airline: Airline; count: number; min: number | null }>();
    for (const f of allFlights) {
      const k = airlineKey(f.airline);
      const cur = m.get(k);
      if (cur) { cur.count++; if (f.price != null) cur.min = cur.min == null ? f.price : Math.min(cur.min, f.price); }
      else m.set(k, { key: k, airline: f.airline, count: 1, min: f.price });
    }
    return [...m.values()].sort((a, b) => byPrice({ price: a.min } as Flight, { price: b.min } as Flight));
  }, [allFlights]);
  const hasMixedBookable = allFlights.some(isBookable) && allFlights.some((f) => !isBookable(f));
  const filtersOn = airlines.size > 0 || dayparts.size > 0 || bookableOnly;

  const refine = useCallback((fs: Flight[]) => fs
    .filter((f) => !airlines.size || airlines.has(airlineKey(f.airline)))
    .filter((f) => !dayparts.size || dayparts.has(daypartOf(f)))
    .filter((f) => !bookableOnly || isBookable(f))
    .sort(SORTERS[sort]), [airlines, dayparts, bookableOnly, sort]);

  const toggle = <T,>(set: Set<T>, v: T) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n; };
  const clearFilters = () => { setAirlines(new Set()); setDayparts(new Set()); setBookableOnly(false); };

  const select = (legKey: string, f: Flight) => {
    if (!isBookable(f)) return;
    setLegs((prev) => prev.map((l) => (l.key === legKey ? { ...l, selected: l.selected === f.id ? null : f.id } : l)));
  };
  const selected = legs.map((l) => l.flights.find((f) => f.id === l.selected)).filter((f): f is Flight => !!f);
  const allSelected = legs.length > 0 && legs.every((l) => l.selected);
  const qPax = query?.pax ?? 1;
  const continueToBooking = () => {
    if (!allSelected || !query) return;
    if (query.trip === "oneway") router.push(`/flights/${selected[0].id}/book?pax=${qPax}`);
    else if (query.trip === "return") router.push(`/flights/${selected[0].id}/book?returnId=${selected[1].id}&pax=${qPax}`);
    else router.push(`/flights/book?ids=${selected.map((f) => f.id).join(",")}&trip=multistop&pax=${qPax}`);
  };

  // Summary tabs (single-leg searches): best value for each sort, after filters.
  const singleLeg = legs.length === 1 ? refine(legs[0].flights) : [];
  const best = singleLeg.length ? {
    price: [...singleLeg].sort(SORTERS.price)[0],
    duration: [...singleLeg].sort(SORTERS.duration)[0],
    departure: [...singleLeg].sort(SORTERS.departure)[0],
  } : null;

  const filterPanel = legs.length > 0 && allFlights.length > 0 && (
    <FilterPanel
      airlineFacets={airlineFacets} airlines={airlines} onAirline={(k) => setAirlines((s) => toggle(s, k))}
      dayparts={dayparts} onDaypart={(d) => setDayparts((s) => toggle(s, d))}
      showBookable={hasMixedBookable} bookableOnly={bookableOnly} onBookable={() => setBookableOnly((b) => !b)}
      filtersOn={filtersOn} onClear={clearFilters}
    />
  );

  return (
    <main className="min-h-dvh bg-gray-50 pb-28">
      {/* Search header */}
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 sm:py-4">
          {query && !editing && (
            <SearchSummary query={query} onEdit={() => setEditing(true)} />
          )}
          <div className={query && !editing ? "hidden lg:block lg:mt-3" : ""}>
            <SearchForm
              trip={trip} setTrip={setTrip} from={from} setFrom={setFrom} to={to} setTo={setTo}
              depart={depart} setDepart={setDepart} ret={ret} setRet={setRet} pax={pax} setPax={setPax}
              legs={legsDraft} setLegs={setLegsDraft} today={today} onSubmit={submit} loading={loading}
              error={formError} onCancel={query && editing ? () => { loadDraft(query); setEditing(false); setFormError(""); } : undefined}
            />
          </div>
        </div>
        {query && query.trip !== "multistop" && (
          <DateStrip date={query.depart} today={today} onPick={changeDate} disabled={loading} />
        )}
      </div>

      {!query && !loading && (
        <div className="max-w-md mx-auto px-6 py-16 text-center">
          <h1 className="text-xl font-bold text-balance">Where are you flying?</h1>
          <p className="mt-2 text-sm text-gray-600 text-pretty">Choose your cities and date above to compare flights across Nigerian airlines.</p>
        </div>
      )}

      {query && (
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6 lg:grid lg:grid-cols-[16rem_1fr] lg:gap-6 lg:items-start">
          {/* Filters: sidebar on desktop, collapsible on phones */}
          <aside className="mb-4 lg:mb-0 lg:sticky lg:top-20">
            {filterPanel && (
              <>
                <details className="lg:hidden rounded-xl border border-gray-200 bg-white">
                  <summary className="cursor-pointer select-none px-4 py-3 text-sm font-medium flex items-center justify-between">
                    <span>Filters{filtersOn && <span className="ml-2 rounded-full bg-indigo-100 text-indigo-700 px-2 py-0.5 text-xs">on</span>}</span>
                    <span className="text-gray-400 text-xs">tap to open</span>
                  </summary>
                  <div className="px-4 pb-4">{filterPanel}</div>
                </details>
                <div className="hidden lg:block rounded-xl border border-gray-200 bg-white p-4">{filterPanel}</div>
              </>
            )}
            {routeStats.length > 0 && <ReliabilityBox stats={routeStats} from={query.from} to={query.to} />}
          </aside>

          <div className="space-y-6 min-w-0">
            {loading && <ResultsSkeleton />}

            {!loading && legs.map((leg) => {
              const shown = refine(leg.flights);
              const past = leg.date < today;
              return (
                <section key={leg.key} aria-labelledby={`h-${leg.key}`}>
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <div>
                      <h2 id={`h-${leg.key}`} className="text-lg font-bold text-balance">{leg.title}</h2>
                      <p className="text-sm text-gray-600">
                        {city(leg.from)} → {city(leg.to)} · {dayLabel(leg.date, { weekday: "long", day: "numeric", month: "long" })}
                      </p>
                    </div>
                    {leg.flights.length > 0 && (
                      <p className="text-xs text-gray-500 tabular-nums">
                        {shown.length === leg.flights.length ? `${leg.flights.length} flights` : `${shown.length} of ${leg.flights.length} flights`}
                      </p>
                    )}
                  </div>

                  {legs.length === 1 && best && (
                    <SortTabs sort={sort} onSort={setSort} best={best} />
                  )}
                  {legs.length > 1 && leg === legs[0] && (
                    <SortTabs sort={sort} onSort={setSort} best={null} />
                  )}

                  {leg === legs[0] && leg.flights.some((f) => f.source !== "database") && (
                    <p className="mb-3 text-xs text-gray-600 text-pretty">
                      Prices can differ by where you book. Google Flights fares are in US dollars, shown here in naira at today&apos;s rate; airlines sell in naira on their own websites, where you book and pay.
                    </p>
                  )}
                  {leg.flights.length > 0 && leg.source === "database" && (
                    <p className="mb-3 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800 text-pretty">
                      Google Flights isn&apos;t available for this search right now. Times come from airline schedules; fares are shown only where we have a real one, so check the airline&apos;s website for the rest.
                    </p>
                  )}

                  {leg.error ? (
                    <EmptyState title="We couldn't load flights" body="Something went wrong on our side. Please try again."
                      action={{ label: "Try again", onClick: () => query && runSearch(query) }} />
                  ) : past ? (
                    <EmptyState title="That date has passed" body="Pick today or a later date to see flights."
                      action={leg.key === "out" ? { label: "Search today", onClick: () => changeDate(today) } : undefined} />
                  ) : leg.flights.length === 0 ? (
                    <EmptyState title="No flights found on this date" body={`We couldn't find nonstop flights from ${city(leg.from)} to ${city(leg.to)}.`}
                      action={leg.key === "out" ? { label: `Try ${dayLabel(addDays(leg.date, 1))}`, onClick: () => changeDate(addDays(leg.date, 1)) } : undefined} />
                  ) : shown.length === 0 ? (
                    <EmptyState title="No flights match your filters" body="Remove a filter to see more flights." action={{ label: "Clear filters", onClick: clearFilters }} />
                  ) : (
                    <ul className="space-y-3">
                      {shown.map((f) => (
                        <li key={f.id}>
                          <FlightCard flight={f} selected={leg.selected === f.id} onSelect={() => select(leg.key, f)}
                            onTime={f.airline.id ? onTime[f.airline.id] : undefined} />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      )}

      {/* Selection bar */}
      {selected.length > 0 && !loading && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-gray-200 bg-white shadow-lg pb-[env(safe-area-inset-bottom)]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-gray-500 truncate">
                {selected.map((f) => f.flightNumber).join(" + ")} · {qPax} passenger{qPax > 1 ? "s" : ""}
              </p>
              <p className="text-lg font-bold text-gray-900 tabular-nums">{formatPrice(selected.reduce((s, f) => s + (f.price ?? 0), 0) * qPax)}</p>
            </div>
            <button onClick={continueToBooking} disabled={!allSelected}
              className="shrink-0 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:bg-gray-300 disabled:text-gray-600">
              {allSelected ? "Continue to booking" : `Choose ${legs.length - selected.length} more`}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

// ---------- pieces ----------
const inputCls = "w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500";

function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-xs font-medium text-gray-600 mb-1">{label}</span>
      {children}
    </label>
  );
}

function CitySelect({ value, onChange, placeholder = "Select city" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>
      <option value="">{placeholder}</option>
      {AIRPORTS.map((a) => <option key={a.code} value={a.code}>{a.city} ({a.code})</option>)}
    </select>
  );
}

function SearchSummary({ query, onEdit }: { query: Query; onEdit: () => void }) {
  const route = query.trip === "multistop"
    ? query.legs.map((l) => l.from).concat(query.legs.at(-1)!.to).join(" → ")
    : `${city(query.from)} ${query.trip === "return" ? "⇄" : "→"} ${city(query.to)}`;
  const when = query.trip === "multistop"
    ? `${query.legs.length} flights`
    : query.trip === "return" && query.ret ? `${dayLabel(query.depart)} – ${dayLabel(query.ret)}` : dayLabel(query.depart);
  return (
    <div className="flex items-center justify-between gap-3 lg:hidden">
      <div className="min-w-0">
        <p className="font-semibold text-gray-900 truncate">{route}</p>
        <p className="text-xs text-gray-600">{when} · {query.pax} passenger{query.pax > 1 ? "s" : ""}</p>
      </div>
      <button onClick={onEdit} className="shrink-0 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">Edit</button>
    </div>
  );
}

function SearchForm(p: {
  trip: Trip; setTrip: (t: Trip) => void; from: string; setFrom: (v: string) => void; to: string; setTo: (v: string) => void;
  depart: string; setDepart: (v: string) => void; ret: string; setRet: (v: string) => void; pax: number; setPax: (n: number) => void;
  legs: MultiLeg[]; setLegs: (l: MultiLeg[]) => void; today: string; onSubmit: (e: React.FormEvent) => void; loading: boolean;
  error: string; onCancel?: () => void;
}) {
  const updateLeg = (i: number, k: keyof MultiLeg, v: string) => p.setLegs(p.legs.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const paxSelect = (
    <Field label="Passengers">
      <select value={p.pax} onChange={(e) => p.setPax(Number(e.target.value))} className={inputCls}>
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
    </Field>
  );
  return (
    <form onSubmit={p.onSubmit} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg bg-gray-100 p-1" role="group" aria-label="Trip type">
          {(["oneway", "return", "multistop"] as const).map((t) => (
            <button key={t} type="button" aria-pressed={p.trip === t} onClick={() => p.setTrip(t)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${p.trip === t ? "bg-white text-indigo-700 shadow-sm" : "text-gray-600 hover:text-gray-900"}`}>
              {t === "oneway" ? "One way" : t === "return" ? "Return" : "Multi-city"}
            </button>
          ))}
        </div>
        {p.onCancel && <button type="button" onClick={p.onCancel} className="text-sm text-gray-600 hover:text-gray-900 lg:hidden">Cancel</button>}
      </div>

      {p.trip !== "multistop" ? (
        <div className={`grid grid-cols-2 gap-3 lg:items-end ${p.trip === "return" ? "lg:grid-cols-[1fr_auto_1fr_10rem_10rem_8rem_auto]" : "lg:grid-cols-[1fr_auto_1fr_10rem_8rem_auto]"}`}>
          <Field label="From"><CitySelect value={p.from} onChange={p.setFrom} /></Field>
          <button type="button" aria-label="Swap cities" onClick={() => { const f = p.from; p.setFrom(p.to); p.setTo(f); }}
            className="hidden lg:flex size-10 items-center justify-center rounded-full border border-gray-300 text-gray-600 hover:bg-gray-50">⇄</button>
          <Field label="To"><CitySelect value={p.to} onChange={p.setTo} /></Field>
          <Field label="Depart"><input type="date" min={p.today} value={p.depart} onChange={(e) => p.setDepart(e.target.value)} className={inputCls} /></Field>
          {p.trip === "return" ? (
            <Field label="Return"><input type="date" min={p.depart || p.today} value={p.ret} onChange={(e) => p.setRet(e.target.value)} className={inputCls} /></Field>
          ) : null}
          {paxSelect}
          <button type="submit" disabled={p.loading}
            className="col-span-2 lg:col-span-1 rounded-lg bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:bg-gray-300">
            {p.loading ? "Searching…" : "Search"}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {p.legs.map((l, i) => (
            <fieldset key={i} className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_10rem_auto] sm:items-end">
              <legend className="sr-only">Flight {i + 1}</legend>
              <Field label={`Flight ${i + 1} from`}><CitySelect value={l.from} onChange={(v) => updateLeg(i, "from", v)} /></Field>
              <Field label="To"><CitySelect value={l.to} onChange={(v) => updateLeg(i, "to", v)} /></Field>
              <Field label="Date"><input type="date" min={p.today} value={l.date} onChange={(e) => updateLeg(i, "date", e.target.value)} className={inputCls} /></Field>
              {p.legs.length > 2 ? (
                <button type="button" onClick={() => p.setLegs(p.legs.filter((_, j) => j !== i))} aria-label={`Remove flight ${i + 1}`}
                  className="h-10 rounded-lg px-3 text-sm text-gray-600 hover:bg-gray-100">Remove</button>
              ) : <div className="hidden sm:block" />}
            </fieldset>
          ))}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[auto_8rem_auto] sm:items-end sm:justify-between">
            <button type="button" disabled={p.legs.length >= 5} onClick={() => p.setLegs([...p.legs, { from: p.legs.at(-1)?.to || "", to: "", date: "" }])}
              className="col-span-2 sm:col-span-1 justify-self-start text-sm font-medium text-indigo-700 hover:text-indigo-900 disabled:text-gray-400">+ Add another flight</button>
            {paxSelect}
            <button type="submit" disabled={p.loading}
              className="rounded-lg bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:bg-gray-300 self-end">
              {p.loading ? "Searching…" : "Search"}
            </button>
          </div>
        </div>
      )}
      {p.error && <p role="alert" className="text-sm text-red-600">{p.error}</p>}
    </form>
  );
}

function DateStrip({ date, today, onPick, disabled }: { date: string; today: string; onPick: (d: string) => void; disabled: boolean }) {
  const start = date < addDays(today, 2) ? today : addDays(date, -2);
  const days = Array.from({ length: 5 }, (_, i) => addDays(start, i));
  return (
    <nav aria-label="Change date" className="border-t border-gray-100">
      <div className="max-w-6xl mx-auto px-2 sm:px-6 flex items-stretch">
        <button aria-label="Earlier dates" disabled={disabled || date <= today} onClick={() => onPick(addDays(date, -1))}
          className="px-2 text-gray-600 hover:text-gray-900 disabled:text-gray-300">‹</button>
        <ul className="flex-1 grid grid-cols-5">
          {days.map((d) => (
            <li key={d}>
              <button onClick={() => onPick(d)} disabled={disabled || d === date} aria-current={d === date ? "date" : undefined}
                className={`w-full py-2 text-center text-xs sm:text-sm border-b-2 ${d === date ? "border-indigo-600 font-semibold text-indigo-700" : "border-transparent text-gray-600 hover:text-gray-900"}`}>
                <span className="block">{dayLabel(d, { weekday: "short" })}</span>
                <span className="block tabular-nums">{dayLabel(d, { day: "numeric", month: "short" })}</span>
              </button>
            </li>
          ))}
        </ul>
        <button aria-label="Later dates" disabled={disabled} onClick={() => onPick(addDays(date, 1))}
          className="px-2 text-gray-600 hover:text-gray-900 disabled:text-gray-300">›</button>
      </div>
    </nav>
  );
}

function SortTabs({ sort, onSort, best }: { sort: Sort; onSort: (s: Sort) => void; best: Record<Sort, Flight> | null }) {
  const tabs: { id: Sort; label: string; value?: string }[] = [
    { id: "price", label: "Cheapest", value: best?.price.price != null ? formatPrice(best.price.price) : undefined },
    { id: "duration", label: "Fastest", value: best ? formatDuration(best.duration.duration) : undefined },
    { id: "departure", label: "Earliest", value: best ? formatTime(best.departure.departureTime) : undefined },
  ];
  return (
    <div className="mb-3 grid grid-cols-3 rounded-xl border border-gray-200 bg-white overflow-hidden" role="group" aria-label="Sort flights">
      {tabs.map((t) => (
        <button key={t.id} aria-pressed={sort === t.id} onClick={() => onSort(t.id)}
          className={`px-2 py-2.5 text-left sm:px-4 border-b-2 ${sort === t.id ? "border-indigo-600 bg-indigo-50" : "border-transparent hover:bg-gray-50"}`}>
          <span className={`block text-sm font-semibold ${sort === t.id ? "text-indigo-700" : "text-gray-900"}`}>{t.label}</span>
          {t.value && <span className="block text-xs text-gray-600 tabular-nums">{t.value}</span>}
        </button>
      ))}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`w-full flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm ${on ? "border-indigo-600 bg-indigo-50 text-indigo-900" : "border-gray-200 text-gray-700 hover:border-gray-300"}`}>
      {children}
    </button>
  );
}

function FilterPanel(p: {
  airlineFacets: { key: string; airline: Airline; count: number; min: number | null }[];
  airlines: Set<string>; onAirline: (k: string) => void;
  dayparts: Set<Daypart>; onDaypart: (d: Daypart) => void;
  showBookable: boolean; bookableOnly: boolean; onBookable: () => void;
  filtersOn: boolean; onClear: () => void;
}) {
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-900">Filters</h2>
        {p.filtersOn && <button onClick={p.onClear} className="text-xs font-medium text-indigo-700 hover:text-indigo-900">Clear all</button>}
      </div>
      {p.showBookable && (
        <Chip on={p.bookableOnly} onClick={p.onBookable}>
          <span>Book on NFlightz only</span>
        </Chip>
      )}
      <div>
        <h3 className="mb-2 text-xs font-medium text-gray-600">Departure time</h3>
        <div className="space-y-1.5">
          {DAYPARTS.map((d) => (
            <Chip key={d.id} on={p.dayparts.has(d.id)} onClick={() => p.onDaypart(d.id)}>
              <span>{d.label}</span><span className="text-xs text-gray-500">{d.hint}</span>
            </Chip>
          ))}
        </div>
      </div>
      <div>
        <h3 className="mb-2 text-xs font-medium text-gray-600">Airlines</h3>
        <div className="space-y-1.5">
          {p.airlineFacets.map((a) => (
            <Chip key={a.key} on={p.airlines.has(a.key)} onClick={() => p.onAirline(a.key)}>
              <span className="truncate">{a.airline.name} <span className="text-xs text-gray-500">({a.count})</span></span>
              <span className="shrink-0 text-xs text-gray-600 tabular-nums">{a.min != null ? formatPrice(a.min) : "no fare"}</span>
            </Chip>
          ))}
        </div>
      </div>
    </div>
  );
}

function ReliabilityBox({ stats, from, to }: { stats: RouteStat[]; from: string; to: string }) {
  const rows = [...stats].filter((s) => s.stats.onTimePercentage != null).sort((a, b) => b.stats.onTimePercentage! - a.stats.onTimePercentage!);
  if (!rows.length) return null;
  return (
    <details className="mt-4 rounded-xl border border-gray-200 bg-white">
      <summary className="cursor-pointer select-none px-4 py-3 text-sm font-medium">On-time records, {from} → {to}</summary>
      <div className="px-4 pb-4">
        <table className="w-full text-xs">
          <thead><tr className="text-gray-500"><th className="text-left font-medium py-1">Airline</th><th className="text-right font-medium">On time</th><th className="text-right font-medium">Avg delay</th></tr></thead>
          <tbody className="tabular-nums">
            {rows.map((s) => (
              <tr key={s.airlineId} className="border-t border-gray-100">
                <td className="py-1.5 pr-2 text-gray-800">{s.airlineName}</td>
                <td className="text-right text-gray-900 font-medium">{Math.round(s.stats.onTimePercentage!)}%</td>
                <td className="text-right text-gray-600">{s.stats.avgDelayMinutes != null ? `${s.stats.avgDelayMinutes}m` : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-[11px] text-gray-500 text-pretty">Estimated from industry data, not live tracking.</p>
      </div>
    </details>
  );
}

function FlightCard({ flight: f, selected, onSelect, onTime }: { flight: Flight; selected: boolean; onSelect: () => void; onTime?: number }) {
  const bookable = isBookable(f);
  const live = f.source !== "database";
  return (
    <article className={`rounded-xl border bg-white p-4 ${selected ? "border-indigo-600 ring-2 ring-indigo-200" : "border-gray-200"}`}>
      <div className="grid gap-3 md:grid-cols-[13rem_1fr_9.5rem] md:items-center md:gap-4">
        {/* Airline */}
        <div className="flex items-center gap-2.5 min-w-0">
          <AirlineLogo logo={f.airline.logo} name={f.airline.name} code={f.airline.iata} />
          <div className="min-w-0">
            <p className="text-sm font-medium text-gray-900 truncate">{f.airline.name}</p>
            <p className="text-xs text-gray-500 tabular-nums">{f.flightNumber}{f.aircraft ? ` · ${f.aircraft}` : ""}</p>
          </div>
        </div>

        {/* Times */}
        <div className="flex items-center gap-3">
          <div>
            <p className="text-lg font-bold tabular-nums whitespace-nowrap">{formatTime(f.departureTime)}</p>
            <p className="text-xs text-gray-500">{f.origin.code}</p>
          </div>
          <div className="flex-1 text-center min-w-16">
            <p className="text-xs text-gray-600 tabular-nums">{formatDuration(f.duration)}</p>
            <div className="my-1 h-px bg-gray-300" />
            <p className="text-[11px] text-gray-500">Nonstop</p>
          </div>
          <div className="text-right md:text-left">
            <p className="text-lg font-bold tabular-nums whitespace-nowrap">{formatTime(f.arrivalTime)}</p>
            <p className="text-xs text-gray-500">{f.destination.code}</p>
          </div>
        </div>

        {/* Price + main action */}
        <div className="flex items-center justify-between gap-4 border-t border-gray-100 pt-3 md:border-0 md:pt-0 md:flex-col md:items-end md:justify-center md:gap-2">
          <div className="md:text-right">
            {f.price != null ? (
              <>
                <p className="text-xl font-bold text-gray-900 tabular-nums whitespace-nowrap">{formatPrice(f.price)}</p>
                <p className="text-[11px] text-gray-500">{fareLabel(f)}</p>
              </>
            ) : (
              <>
                <p className="text-sm font-semibold text-gray-900">No fare found</p>
                <p className="text-[11px] text-gray-500">Check the airline&apos;s price</p>
              </>
            )}
          </div>
          {bookable ? (
            <button onClick={onSelect} aria-pressed={selected}
              className={`rounded-lg px-4 py-2 text-sm font-semibold whitespace-nowrap ${selected ? "bg-indigo-600 text-white hover:bg-indigo-700" : "border border-indigo-600 text-indigo-700 hover:bg-indigo-50"}`}>
              {selected ? "Selected ✓" : "Select"}
            </button>
          ) : f.airlineUrl ? (
            <a href={f.airlineUrl} target="_blank" rel="noopener noreferrer" aria-label={`Book ${f.flightNumber} on the ${siteName(f, "airline")}`}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white whitespace-nowrap hover:bg-indigo-700">
              Book with airline ↗
            </a>
          ) : (
            <a href={googleUrl(f)} target="_blank" rel="noopener noreferrer"
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-800 whitespace-nowrap hover:bg-gray-50">
              Google Flights ↗
            </a>
          )}
        </div>
      </div>

      {/* Where else to book + reliability */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs">
        {onTime != null ? (
          <p className="flex items-center gap-1.5 text-gray-600" title="Estimated from industry data, not live tracking">
            <span className={`size-2 rounded-full ${onTime >= 75 ? "bg-green-500" : onTime >= 60 ? "bg-yellow-500" : "bg-red-500"}`} />
            <span className="tabular-nums">{Math.round(onTime)}% on time</span>
          </p>
        ) : <span />}
        <BookWith flight={f} />
      </div>
      {!bookable && f.airlineUrl && f.airlineOpens && f.airlineOpens !== "results" && (
        <p className="mt-2 text-xs text-gray-600 md:text-right text-pretty">
          On the airline&apos;s site, {f.airlineOpens === "route" ? "choose" : `search ${f.origin.code} to ${f.destination.code} and choose`} one way and {dayLabel(lagosDay(f.departureTime), { day: "numeric", month: "short" })}.
        </p>
      )}
    </article>
  );
}

// Every place to book this flight, with its price where we know it, so people can
// compare Google Flights against the airline's own website before paying.
function BookWith({ flight: f }: { flight: Flight }) {
  const fares = f.fares ?? [];
  const sources: ("airline" | "google")[] = f.airlineUrl ? ["airline", "google"] : ["google"];
  const rows = sources
    .map((src) => ({ src, fare: fares.find((x) => x.source === src) }))
    .sort((a, b) => (a.fare?.price ?? Infinity) - (b.fare?.price ?? Infinity));
  const cheapest = fares.length > 1 ? fares[0].source : null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-gray-600">
      <span>Compare:</span>
      {rows.map(({ src, fare }) => (
        <a key={src} href={siteUrl(f, src)} target="_blank" rel="noopener noreferrer"
          className="font-medium text-indigo-700 hover:text-indigo-900 underline-offset-2 hover:underline">
          {siteName(f, src)}{" "}
          <span className="tabular-nums">{fare ? formatPrice(fare.price) : "check price"}</span>
          {cheapest === src && <span className="ml-1 rounded bg-green-100 px-1 text-[10px] font-semibold text-green-800">cheapest</span>} ↗
        </a>
      ))}
    </div>
  );
}

type FareT = NonNullable<Flight["fares"]>[number];
const lagosDay = (iso: string) => new Date(Date.parse(iso) + 3600e3).toISOString().slice(0, 10);
const siteName = (f: Flight, src: "google" | "airline") => (src === "google" ? "Google Flights" : `${shortName(f.airline.name)} website`);
const siteUrl = (f: Flight, src: "google" | "airline") => (src === "google" ? googleUrl(f) : f.airlineUrl || googleUrl(f));
const checkedNote = (fare: FareT) =>
  fare.checkedAt ? `checked ${dayLabel(fare.checkedAt.slice(0, 10), { day: "numeric", month: "short" })}` : "live";

/** The fare behind the big price on the card. */
function mainFare(f: Flight): FareT | undefined {
  const fares = f.fares ?? [];
  if (f.bookable !== false && f.fareSource) return fares.find((x) => x.source === f.fareSource) ?? { source: f.fareSource, price: f.price ?? 0, checkedAt: f.fareCheckedAt };
  return fares[0];
}

function fareLabel(f: Flight) {
  const m = mainFare(f);
  if (!m) return null;
  return <>{siteName(f, m.source)} fare{m.source === "google" && m.priceUsd != null && <span className="tabular-nums"> (${m.priceUsd})</span>} · {checkedNote(m)}</>;
}

const shortName = (n: string) => n.replace(/\s+(Airways|Airlines|Air Lines)$/i, "");

function EmptyState({ title, body, action }: { title: string; body: string; action?: { label: string; onClick: () => void } }) {
  return (
    <div className="rounded-xl border border-dashed border-gray-300 bg-white px-6 py-10 text-center">
      <h3 className="font-semibold text-gray-900 text-balance">{title}</h3>
      <p className="mt-1 text-sm text-gray-600 text-pretty">{body}</p>
      {action && (
        <button onClick={action.onClick} className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">{action.label}</button>
      )}
    </div>
  );
}

function ResultsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Searching flights" className="space-y-3">
      <p className="text-sm text-gray-600">Searching live fares… this can take a few seconds.</p>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="rounded-xl border border-gray-200 bg-white p-4 motion-safe:animate-pulse">
          <div className="grid gap-3 md:grid-cols-[13rem_1fr_9.5rem] md:items-center md:gap-4">
            <div className="flex items-center gap-2.5"><div className="h-8 w-16 rounded bg-gray-200" /><div className="h-4 w-24 rounded bg-gray-200" /></div>
            <div className="h-6 rounded bg-gray-200" />
            <div className="h-8 w-28 rounded bg-gray-200" />
          </div>
        </div>
      ))}
    </div>
  );
}
