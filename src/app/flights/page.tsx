"use client";

import { useRouter } from "next/navigation";
import { Suspense, useEffect, useState, useRef, useCallback } from "react";
import { formatPrice, formatDuration, formatTime } from "@/lib/utils";
import { RouteStatsPanel, ReliabilityBadge } from "@/components/FlightStats";

interface Airline { id?: string | null; name: string; iata: string | null; logo: string | null }
interface Flight {
  id: string; flightNumber: string; airline: Airline;
  origin: { code: string; city?: string }; destination: { code: string; city?: string };
  departureTime: string; arrivalTime: string; duration: number;
  price: number; currency: string; availableSeats: number | null; aircraft: string | null;
  source?: string; bookable?: boolean; bookingUrl?: string | null;
}

// Live results (e.g. Google Flights) can't be booked on NFlightz: we link out instead.
const isBookable = (f: Flight) => f.bookable !== false;

async function searchLeg(params: Record<string, string>) {
  const res = await fetch(`/api/flights/search-live?${new URLSearchParams(params)}`);
  return res.json();
}
interface LegResult {
  label: string; from: string; to: string; date: string;
  flights: Flight[]; selected: string | null;
}
interface MultiLeg { from: string; to: string; date: string; }

interface RouteStatEntry {
  airlineId: string;
  airlineName: string;
  airlineLogo: string | null;
  airlineIata: string | null;
  stats: {
    onTimePercentage: number | null;
    avgDelayMinutes: number | null;
    cancellationRate: number | null;
    diversionRate: number | null;
    reliabilityScore: number | null;
    dataQuality?: string;
  };
}

const AIRPORTS = [
  { code: "LOS", city: "Lagos" }, { code: "ABV", city: "Abuja" },
  { code: "KAN", city: "Kano" }, { code: "PHC", city: "Port Harcourt" },
  { code: "ENU", city: "Enugu" }, { code: "QUO", city: "Uyo" },
  { code: "CBQ", city: "Calabar" }, { code: "BNI", city: "Benin City" },
  { code: "QOW", city: "Owerri" }, { code: "ILR", city: "Ilorin" },
  { code: "IBA", city: "Ibadan" }, { code: "JOS", city: "Jos" },
  { code: "KAD", city: "Kaduna" }, { code: "AKR", city: "Akure" },
  { code: "ABB", city: "Asaba" }, { code: "MDG", city: "Maiduguri" },
  { code: "SKO", city: "Sokoto" }, { code: "YOL", city: "Yola" },
  { code: "QRW", city: "Warri" }, { code: "GMO", city: "Gombe" },
  { code: "BCU", city: "Bauchi" }, { code: "DKA", city: "Katsina" },
];

function getReliabilityColor(pct: number | null): string {
  if (pct === null) return "text-gray-400";
  if (pct >= 75) return "text-green-600";
  if (pct >= 60) return "text-yellow-600";
  if (pct >= 45) return "text-orange-600";
  return "text-red-600";
}

function getReliabilityBg(pct: number | null): string {
  if (pct === null) return "bg-gray-100";
  if (pct >= 75) return "bg-green-50";
  if (pct >= 60) return "bg-yellow-50";
  if (pct >= 45) return "bg-orange-50";
  return "bg-red-50";
}

function FlightCard({ flight, selected, onSelect }: { flight: Flight; selected: boolean; onSelect: () => void }) {
  return (
    <div onClick={isBookable(flight) ? onSelect : undefined}
      className={`bg-white rounded-xl border-2 p-4 hover:shadow-md transition ${isBookable(flight) ? "cursor-pointer" : ""} ${selected ? "border-indigo-500 bg-indigo-50/40 ring-2 ring-indigo-200" : "border-gray-200 hover:border-indigo-200"}`}
    >
      {/* Phones: airline + price on top, times below. sm+: one row. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="flex items-start justify-between gap-3 sm:order-2 sm:contents">
          <div className="flex items-center gap-2 min-w-0 sm:order-2 sm:flex-1">
            {flight.airline.logo && <img src={flight.airline.logo} alt="" className="w-6 h-6 object-contain shrink-0" />}
            <div className="min-w-0">
              <p className="font-medium text-sm leading-tight truncate">{flight.airline.name}</p>
              <p className="text-[10px] text-gray-400">{flight.flightNumber}</p>
            </div>
          </div>
          <div className="text-right shrink-0 sm:order-3">
            <p className="text-lg sm:text-xl font-bold text-indigo-600 whitespace-nowrap">{formatPrice(flight.price)}</p>
            {flight.source === "database" && <p className="text-[10px] text-amber-600" title="Estimated from typical fares on this route; final price confirmed at booking">est. fare</p>}
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 sm:order-1 sm:justify-start sm:gap-4">
          <div className="text-center">
            <p className="text-base sm:text-lg font-bold whitespace-nowrap">{formatTime(flight.departureTime)}</p>
            <p className="text-[10px] text-gray-500">{flight.origin.code}</p>
          </div>
          <div className="text-center flex-1 sm:flex-none sm:min-w-[60px]">
            <p className="text-[10px] text-gray-400">{formatDuration(flight.duration)}</p>
            <div className="flex items-center gap-0.5 my-0.5">
              <div className="flex-1 sm:flex-none sm:w-6 h-px bg-gray-300" />
              <svg className="w-2 h-2 text-indigo-400 shrink-0" fill="currentColor" viewBox="0 0 20 20"><path d="M10.894 2.553a1 1 0 00-1.788 0l-7 14a1 1 0 001.169 1.409l5-1.429A1 1 0 009 15.571V11a1 1 0 112 0v4.571a1 1 0 00.725.962l5 1.428a1 1 0 001.17-1.408l-7-14z" /></svg>
              <div className="flex-1 sm:flex-none sm:w-6 h-px bg-gray-300" />
            </div>
          </div>
          <div className="text-center">
            <p className="text-base sm:text-lg font-bold whitespace-nowrap">{formatTime(flight.arrivalTime)}</p>
            <p className="text-[10px] text-gray-500">{flight.destination.code}</p>
          </div>
        </div>
      </div>
      <div className="mt-2 pt-2 border-t border-gray-100 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex items-center gap-3">
          {flight.airline.id && <FlightCardStats airlineId={flight.airline.id} />}
          {flight.availableSeats != null && <p className="text-[10px] text-gray-400">{flight.availableSeats} seats</p>}
        </div>
        {!isBookable(flight) && (
          <a href={flight.bookingUrl || `https://www.google.com/travel/flights?q=${encodeURIComponent(`${flight.flightNumber} ${flight.origin.code} to ${flight.destination.code}`)}`}
            target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}
            className="text-[11px] font-medium text-indigo-600 hover:text-indigo-800 whitespace-nowrap">
            Book on Google Flights ↗
          </a>
        )}
      </div>
    </div>
  );
}

// Small component to fetch & display per-airline stats badge on each card
function FlightCardStats({ airlineId }: { airlineId: string }) {
  const [pct, setPct] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/flights/stats?airlineId=${airlineId}`)
      .then(r => r.json())
      .then(data => {
        if (!cancelled && data?.stats?.onTimePercentage != null) {
          setPct(data.stats.onTimePercentage);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [airlineId]);

  if (pct === null) return null;

  return (
    <span className={`text-[10px] font-medium ${getReliabilityColor(pct)} flex items-center justify-end gap-0.5 mt-0.5`}>
      <span className={`inline-block w-1.5 h-1.5 rounded-full ${
        pct >= 75 ? "bg-green-500" : pct >= 60 ? "bg-yellow-500" : pct >= 45 ? "bg-orange-500" : "bg-red-500"
      }`} />
      {pct}% on-time
    </span>
  );
}

export default function FlightsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><div className="animate-spin w-8 h-8 border-4 border-indigo-200 border-t-indigo-600 rounded-full" /></div>}>
      <FlightsPageContent />
    </Suspense>
  );
}

function FlightsPageContent() {
  const router = useRouter();
  const today = new Date().toISOString().split("T")[0];

  const [tripType, setTripType] = useState<"oneway" | "return" | "multistop">("oneway");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [depart, setDepart] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [pax, setPax] = useState(1);
  const [sortBy, setSortBy] = useState("price");
  const [airlineFilter, setAirlineFilter] = useState("");
  const [multiLegs, setMultiLegs] = useState<MultiLeg[]>([
    { from: "", to: "", date: "" },
    { from: "", to: "", date: "" },
  ]);

  const [legResults, setLegResults] = useState<LegResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [redirectTo, setRedirectTo] = useState<string | null>(null);
  const [routeStats, setRouteStats] = useState<RouteStatEntry[] | null>(null);
  const [showStats, setShowStats] = useState(true);
  const fetchedRef = useRef(false);

  useEffect(() => { if (redirectTo) router.push(redirectTo); }, [redirectTo, router]);

  // Parse URL params on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const trip = params.get("trip") || "oneway";
    setTripType(trip as any);
    if (params.get("from")) setFrom(params.get("from")!.toUpperCase());
    if (params.get("to")) setTo(params.get("to")!.toUpperCase());
    if (params.get("depart")) setDepart(params.get("depart") || "");
    if (params.get("return")) setReturnDate(params.get("return") || "");
    if (params.get("pax")) setPax(parseInt(params.get("pax") || "1"));
    if (trip === "multistop") {
      const legs = (params.get("legs") || "").split(",").filter(Boolean);
      const dates = (params.get("dates") || "").split(",").filter(Boolean);
      if (legs.length > 0) {
        const parsed = legs.map((leg, i) => {
          const parts = leg.split("-");
          return { from: parts[0]?.toUpperCase() || "", to: parts[1]?.toUpperCase() || "", date: dates[i] || "" };
        });
        setMultiLegs(parsed.length >= 2 ? parsed : [...parsed, { from: "", to: "", date: "" }]);
      }
    }
  }, []);

  // Fetch route stats when from+to change (one-way/return only)
  useEffect(() => {
    if (tripType === "multistop" || !from || !to) {
      setRouteStats(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/flights/stats?from=${from}&to=${to}`)
      .then(r => r.json())
      .then(data => {
        if (!cancelled && data?.stats?.length > 0) {
          setRouteStats(data.stats);
        } else {
          setRouteStats(null);
        }
      })
      .catch(() => { if (!cancelled) setRouteStats(null); });
    return () => { cancelled = true; };
  }, [from, to, tripType]);

  const doFetch = useCallback(async () => {
    setLoading(true);
    setError("");
    setLegResults([]);

    try {
      const legs: LegResult[] = [];

      if (tripType === "multistop") {
        for (let i = 0; i < multiLegs.length; i++) {
          const leg = multiLegs[i];
          if (!leg.from || !leg.to || !leg.date) continue;
          const data = await searchLeg({ from: leg.from, to: leg.to, depart: leg.date, sort: sortBy, airline: airlineFilter, pax: String(pax) });
          legs.push({
            label: `Leg ${i + 1}`,
            from: leg.from, to: leg.to,
            date: leg.date ? new Date(leg.date).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "",
            flights: data.error ? [] : (data.flights || []),
            selected: null,
          });
        }
      } else {
        if (!from || !to || !depart) { setLoading(false); return; }
        const outData = await searchLeg({ from, to, depart, sort: sortBy, airline: airlineFilter, pax: String(pax) });
        if (outData.error) { setError(outData.error); setLoading(false); return; }

        legs.push({
          label: "Outbound", from, to,
          date: depart ? new Date(depart).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "",
          flights: outData.flights || [], selected: null,
        });

        if (tripType === "return" && returnDate) {
          const retData = await searchLeg({ from: to, to: from, depart: returnDate, sort: sortBy, airline: airlineFilter, pax: String(pax) });
          legs.push({
            label: "Return", from: to, to: from,
            date: returnDate ? new Date(returnDate).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "",
            flights: retData.error ? [] : (retData.flights || []), selected: null,
          });
        }
      }

      setLegResults(legs);
    } catch {
      setError("Failed to load flights");
    } finally {
      setLoading(false);
    }
  }, [from, to, depart, returnDate, tripType, pax, sortBy, airlineFilter, multiLegs]);

  // Auto-search when fields change (debounced)
  useEffect(() => {
    if (tripType === "multistop") {
      const validLegs = multiLegs.filter(l => l.from && l.to && l.date);
      if (validLegs.length < 2) return;
    } else {
      if (!from || !to || !depart) return;
    }
    const timer = setTimeout(() => { doFetch(); fetchedRef.current = true; }, 500);
    return () => clearTimeout(timer);
  }, [from, to, depart, returnDate, tripType, pax, sortBy, airlineFilter, multiLegs, doFetch]);

  const handleSearch = () => { doFetch(); };
  const swapAirports = () => { const f = from; setFrom(to); setTo(f); };

  const addMultiLeg = () => { if (multiLegs.length < 5) setMultiLegs([...multiLegs, { from: "", to: "", date: "" }]); };
  const removeMultiLeg = (idx: number) => { if (multiLegs.length > 2) setMultiLegs(multiLegs.filter((_, i) => i !== idx)); };
  const updateMultiLeg = (idx: number, field: keyof MultiLeg, value: string) => {
    const updated = [...multiLegs];
    updated[idx] = { ...updated[idx], [field]: value };
    setMultiLegs(updated);
  };

  const handleSelectFlight = (legLabel: string, flightId: string) => {
    const f = legResults.find(l => l.label === legLabel)?.flights.find(x => x.id === flightId);
    if (f && !isBookable(f)) return; // live-only flights are booked on Google Flights
    setLegResults(prev => prev.map(l => l.label === legLabel ? { ...l, selected: l.selected === flightId ? null : flightId } : l));
  };

  const getSelectedFlights = (): Flight[] => legResults.map(leg => leg.flights.find(f => f.id === leg.selected)).filter((f): f is Flight => !!f);
  const allSelected = legResults.length > 0 && legResults.every(leg => leg.selected !== null);

  const handleContinue = () => {
    const selected = getSelectedFlights();
    if (!allSelected || selected.length === 0) return;
    if (tripType === "oneway") {
      setRedirectTo(`/flights/${selected[0].id}/book?pax=${pax}`);
    } else if (tripType === "return" && selected.length >= 2) {
      setRedirectTo(`/flights/${selected[0].id}/book?returnId=${selected[1].id}&pax=${pax}`);
    } else if (tripType === "multistop" && selected.length >= 2) {
      const ids = selected.map(f => f.id).join(",");
      setRedirectTo(`/flights/book?ids=${ids}&trip=multistop&pax=${pax}`);
    }
  };

  const allAirlines = legResults.length > 0
    ? Array.from(new Map(legResults.flatMap(l => l.flights).filter(f => f.airline?.id).map(f => [f.airline.id as string, f.airline] as const)).values())
    : [];

  const hasSearchParams = from || to || depart || (tripType === "multistop" && multiLegs.some(l => l.from));

  if (error) return <div className="min-h-screen flex items-center justify-center"><p className="text-red-500">{error}</p></div>;

  const showRouteStats = routeStats && routeStats.length > 0 && tripType !== "multistop" && showStats;

  return (
    <main className="min-h-screen bg-gray-50 pb-16">
      {/* Search Form */}
      <div className="bg-white shadow-sm border-b sm:sticky sm:top-14 z-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4">
          <form onSubmit={e => { e.preventDefault(); handleSearch(); }} className="space-y-3">

            {/* Trip Type Toggle */}
            <div className="flex justify-center">
              <div className="inline-flex rounded-lg border border-gray-200 overflow-hidden">
                {(["oneway", "return", "multistop"] as const).map(t => (
                  <button key={t} type="button" onClick={() => setTripType(t)}
                    className={`px-4 py-2 text-sm font-medium transition ${
                      tripType === t ? "bg-indigo-600 text-white" : "bg-white text-gray-600 hover:bg-gray-50"
                    }`}>
                    {t === "oneway" ? "→ One Way" : t === "return" ? "⇄ Return" : "↗ Multi-City"}
                  </button>
                ))}
              </div>
            </div>

            {/* One Way / Return Form */}
            {(tripType === "oneway" || tripType === "return") && (
              <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 items-end">
                <div>
                  <label className="block text-[10px] font-medium text-gray-500 mb-1 uppercase">From</label>
                  <select value={from} onChange={e => setFrom(e.target.value)}
                    className="w-full px-2 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
                    <option value="">City</option>
                    {AIRPORTS.map(a => <option key={a.code} value={a.code}>{a.city} ({a.code})</option>)}
                  </select>
                </div>
                <div className="hidden lg:flex justify-center">
                  <button type="button" onClick={swapAirports} className="mt-5 p-1.5 rounded-full hover:bg-gray-100 text-gray-400" title="Swap">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" /></svg>
                  </button>
                </div>
                <div>
                  <label className="block text-[10px] font-medium text-gray-500 mb-1 uppercase">To</label>
                  <select value={to} onChange={e => setTo(e.target.value)}
                    className="w-full px-2 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
                    <option value="">City</option>
                    {AIRPORTS.map(a => <option key={a.code} value={a.code}>{a.city} ({a.code})</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-medium text-gray-500 mb-1 uppercase">{tripType === "return" ? "Depart" : "Date"}</label>
                  <input type="date" min={today} value={depart} onChange={e => setDepart(e.target.value)}
                    className="w-full px-2 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                </div>
                {tripType === "return" ? (
                  <div>
                    <label className="block text-[10px] font-medium text-gray-500 mb-1 uppercase">Return</label>
                    <input type="date" min={depart || today} value={returnDate} onChange={e => setReturnDate(e.target.value)}
                      className="w-full px-2 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                  </div>
                ) : (
                  <div>
                    <label className="block text-[10px] font-medium text-gray-500 mb-1 uppercase">Pax</label>
                    <select value={pax} onChange={e => setPax(Number(e.target.value))}
                      className="w-full px-2 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
                      {[1,2,3,4,5,6,7,8,9].map(n => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                )}
                <button type="submit" disabled={loading || !from || !to || !depart}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-300 text-white text-sm font-medium rounded-lg transition">
                  {loading ? "..." : "Search"}
                </button>
              </div>
            )}

            {/* Multi-City Form */}
            {tripType === "multistop" && (
              <div className="space-y-2">
                {multiLegs.map((leg, i) => (
                  <div key={i} className="grid gap-3 grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 items-end">
                    <div className="text-xs font-medium text-gray-500 pt-2">Leg {i + 1}</div>
                    <div>
                      <label className="block text-[10px] font-medium text-gray-400 mb-1 uppercase">From</label>
                      <select value={leg.from} onChange={e => updateMultiLeg(i, "from", e.target.value)}
                        className="w-full px-2 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
                        <option value="">City</option>
                        {AIRPORTS.map(a => <option key={a.code} value={a.code}>{a.city} ({a.code})</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-gray-400 mb-1 uppercase">To</label>
                      <select value={leg.to} onChange={e => updateMultiLeg(i, "to", e.target.value)}
                        className="w-full px-2 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
                        <option value="">City</option>
                        {AIRPORTS.map(a => <option key={a.code} value={a.code}>{a.city} ({a.code})</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-gray-400 mb-1 uppercase">Date</label>
                      <input type="date" min={today} value={leg.date} onChange={e => updateMultiLeg(i, "date", e.target.value)}
                        className="w-full px-2 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                    </div>
                    <div className="flex gap-2">
                      {multiLegs.length > 2 && (
                        <button type="button" onClick={() => removeMultiLeg(i)}
                          className="mt-4 px-2 py-2 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg text-xs font-medium">
                          ✕
                        </button>
                      )}
                      {i === multiLegs.length - 1 && multiLegs.length < 5 && (
                        <button type="button" onClick={addMultiLeg}
                          className="mt-4 px-2 py-2 text-indigo-600 hover:bg-indigo-50 rounded-lg text-xs font-medium">
                          + Add
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                <div className="grid gap-3 grid-cols-3 items-end pt-1">
                  <div>
                    <label className="block text-[10px] font-medium text-gray-500 mb-1 uppercase">Passengers</label>
                    <select value={pax} onChange={e => setPax(Number(e.target.value))}
                      className="w-full px-2 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
                      {[1,2,3,4,5,6,7,8,9].map(n => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-medium text-gray-500 mb-1 uppercase">Sort</label>
                    <select value={sortBy} onChange={e => setSortBy(e.target.value)}
                      className="w-full px-2 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
                      <option value="price">Price</option>
                      <option value="duration">Duration</option>
                      <option value="departure">Earliest</option>
                    </select>
                  </div>
                  <button type="submit" disabled={loading || !multiLegs[0].from || !multiLegs[0].to || !multiLegs[0].date}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-300 text-white text-sm font-medium rounded-lg transition">
                    {loading ? "Searching..." : "Search All Flights"}
                  </button>
                </div>
              </div>
            )}

            {/* Sort + Airline for one-way/return */}
            {(tripType === "oneway" || tripType === "return") && (
              <div className="flex gap-3 items-end">
                <div className="flex-1">
                  <label className="block text-[10px] font-medium text-gray-500 mb-1 uppercase">Sort</label>
                  <select value={sortBy} onChange={e => setSortBy(e.target.value)}
                    className="w-full px-2 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
                    <option value="price">Price (low to high)</option>
                    <option value="duration">Duration (shortest)</option>
                    <option value="departure">Departure (earliest)</option>
                  </select>
                </div>
                <div className="flex-1">
                  <label className="block text-[10px] font-medium text-gray-500 mb-1 uppercase">Airline</label>
                  <select value={airlineFilter} onChange={e => setAirlineFilter(e.target.value)}
                    className="w-full px-2 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
                    <option value="">All Airlines</option>
                    {allAirlines.map(a => <option key={a.id!} value={a.id!}>{a.name}</option>)}
                  </select>
                </div>
                {tripType === "return" && (
                  <div className="flex-1">
                    <label className="block text-[10px] font-medium text-gray-500 mb-1 uppercase">Passengers</label>
                    <select value={pax} onChange={e => setPax(Number(e.target.value))}
                      className="w-full px-2 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
                      {[1,2,3,4,5,6,7,8,9].map(n => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                )}
              </div>
            )}
          </form>
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div className="py-20 text-center">
          <div className="animate-spin inline-block w-8 h-8 border-4 border-indigo-200 border-t-indigo-600 rounded-full mx-auto" />
          <p className="text-sm text-gray-500 mt-3">Searching flights...</p>
        </div>
      )}

      {/* Results */}
      {!loading && legResults.length > 0 && (
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 space-y-6">

          {/* Route Reliability Stats Panel */}
          {showRouteStats && (
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
                  <svg className="w-4 h-4 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                  </svg>
                  Airline Reliability: {from} → {to}
                </h3>
                <button
                  onClick={() => setShowStats(false)}
                  className="text-[10px] text-gray-400 hover:text-gray-600 transition"
                >
                  Hide
                </button>
              </div>
              <RouteStatsPanel from={from} to={to} stats={routeStats} />
            </div>
          )}

          {/* Toggle back to stats if hidden */}
          {!showStats && routeStats && routeStats.length > 0 && (
            <button
              onClick={() => setShowStats(true)}
              className="flex items-center gap-1.5 text-xs text-indigo-600 hover:text-indigo-700 font-medium transition"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
              Show airline reliability stats
            </button>
          )}

          {legResults.map(leg => (
            <div key={leg.label} className="bg-white rounded-xl shadow-md overflow-hidden">
              <div className="bg-gray-50 px-5 py-3 border-b flex items-center justify-between">
                <div>
                  <h2 className="font-semibold">{leg.label}</h2>
                  <p className="text-xs text-gray-500">{leg.date} · {leg.flights.length} flight{leg.flights.length !== 1 ? "s" : ""}
                    {leg.flights.some(f => !isBookable(f)) && <span className="ml-1 text-gray-400">· live fares from Google Flights</span>}</p>
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                  leg.label === "Outbound" ? "bg-indigo-100 text-indigo-700" :
                  leg.label === "Return" ? "bg-amber-100 text-amber-700" :
                  "bg-green-100 text-green-700"
                }`}>{leg.from} → {leg.to}</span>
              </div>
              {leg.flights.length === 0 ? (
                <div className="p-8 text-center text-gray-400 text-sm">No flights available for this leg</div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {leg.flights.map(f => (
                    <FlightCard key={f.id} flight={f} selected={f.id === leg.selected} onSelect={() => handleSelectFlight(leg.label, f.id)} />
                  ))}
                </div>
              )}
            </div>
          ))}

          {allSelected && (
            <div className="sticky bottom-4 bg-white rounded-xl shadow-lg border p-4 flex items-center justify-between z-20">
              <div>
                <p className="text-xs text-gray-500">Total · {pax} passenger{pax > 1 ? "s" : ""} · {getSelectedFlights().length} leg{getSelectedFlights().length !== 1 ? "s" : ""}</p>
                <p className="text-xl font-bold text-indigo-600">{formatPrice(getSelectedFlights().reduce((s, f) => s + f.price, 0) * pax)}</p>
              </div>
              <button onClick={handleContinue}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-6 py-2.5 rounded-lg transition text-sm">
                Continue to Booking
              </button>
            </div>
          )}
        </div>
      )}

      {/* No results */}
      {!loading && legResults.length === 0 && hasSearchParams && (
        <div className="py-20 text-center">
          <div className="text-4xl text-gray-200 mb-3">✈️</div>
          <h2 className="text-lg font-bold mb-1">No flights found</h2>
          <p className="text-sm text-gray-500">Try changing dates or airline filter.</p>
        </div>
      )}

      {/* Initial state */}
      {!loading && !hasSearchParams && (
        <div className="py-20 text-center">
          <div className="text-4xl text-gray-200 mb-3">✈️</div>
          <h2 className="text-lg font-bold mb-1">Search for flights</h2>
          <p className="text-sm text-gray-500">Select your route and dates above, then click Search.</p>
        </div>
      )}
    </main>
  );
}
