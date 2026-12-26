"use client";

import { useEffect, useState } from "react";
import AirlineLogo from "@/components/AirlineLogo";
import { bookingState, Loading, Notice, Page, Tag } from "@/components/Page";
import { cityName } from "@/lib/nigeria";
import { clock, dayLabel, lagosDay, naira } from "@/lib/trip";

interface Stats { airlines: number; airports: number; flights: number; bookings: number }
interface TrafficData {
  since: string; started: boolean; searches: number; toAirlines: number; toGoogle: number;
  sites: { site: string; name: string; logo: string | null; clicks: number }[];
  routes: { route: string; searches: number; clicks: number }[];
}
interface AirlineRow { id: string; name: string; iata: string | null; logo: string | null; _count: { flights: number } }
interface User { id: string; name: string | null; email: string; role: string; createdAt: string; _count: { bookings: number } }
interface Booking {
  id: string; bookingReference: string; passengerName: string; passengerEmail: string;
  totalPrice: number; status: string; paymentStatus: string; createdAt: string; passengers: number;
  legs: { flight: { origin: { code: string }; destination: { code: string } } }[];
}
interface FlightRow {
  id: string; flightNumber: string; airline: { name: string; logo: string | null };
  origin: { code: string }; destination: { code: string };
  departureTime: string; arrivalTime: string; price: number; availableSeats: number; status: string;
}

const TABS = [["overview", "Overview"], ["traffic", "Traffic"], ["flights", "Flights"], ["bookings", "Bookings"], ["users", "Users"]] as const;
const FAILED = "We couldn't load this. Reload the page to try again.";
const when = (iso: string) => `${dayLabel(lagosDay(iso))}, ${clock(iso)}`;

/** Fetch JSON for a URL; loading is simply "the answer isn't for this URL yet". */
function useLoad<T>(url: string) {
  const [got, setGot] = useState<{ url: string; data: T | null } | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const stop = new AbortController();
    fetch(url, { signal: stop.signal })
      .then(async (r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((data) => setGot({ url, data }), () => { if (!stop.signal.aborted) setGot({ url, data: null }); });
    return () => stop.abort();
  }, [url, turn]);
  const loading = got?.url !== url;
  return { data: loading ? null : got.data, loading, reload: () => setTurn((t) => t + 1) };
}

export default function AdminPage() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("overview");
  return (
    <Page title="Admin" top={
      <div className="legs" role="group" aria-label="Admin sections">
        {TABS.map(([k, label]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}><b>{label}</b></button>)}
      </div>
    }>
      {tab === "overview" ? <Overview /> : tab === "traffic" ? <Traffic /> : tab === "flights" ? <Flights /> : tab === "bookings" ? <Bookings /> : <Users />}
    </Page>
  );
}

function Overview() {
  const stats = useLoad<Stats>("/api/admin/stats"), airlines = useLoad<AirlineRow[]>("/api/admin/airlines");
  if (stats.loading || airlines.loading) return <Loading what="overview" />;
  return (
    <>
      {stats.data ? (
        <dl className="totals num">
          {([["Flights", stats.data.flights], ["Airlines", stats.data.airlines], ["Airports", stats.data.airports], ["Bookings", stats.data.bookings]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v.toLocaleString("en-NG")}</dd></div>)}
        </dl>
      ) : <Notice tone="bad">{FAILED}</Notice>}
      <h2>Airlines</h2>
      {airlines.data ? (
        <div className="sheet">
          <table>
            <thead><tr><th>Airline</th><th>Code</th><th className="r">Flights</th></tr></thead>
            <tbody>
              {airlines.data.map((a) => (
                <tr key={a.id}><td><Airline logo={a.logo} name={a.name}>{a.name}</Airline></td><td>{a.iata || "None"}</td><td className="r num">{a._count.flights.toLocaleString("en-NG")}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Notice tone="bad">{FAILED}</Notice>}
    </>
  );
}

const PERIODS = [[7, "7 days"], [30, "30 days"], [90, "90 days"]] as const;
const num = (n: number) => n.toLocaleString("en-NG");

/** Totals behind any deal with an airline: what people search, and which sites we send them to. */
function Traffic() {
  const [days, setDays] = useState<number>(30);
  const { data, loading } = useLoad<TrafficData>(`/api/admin/traffic?days=${days}`);
  return (
    <>
      <div className="tools" role="group" aria-label="Period">
        {PERIODS.map(([d, label]) => <button key={d} type="button" className="chip" aria-pressed={days === d} onClick={() => setDays(d)}>{label}</button>)}
      </div>
      {loading ? <Loading what="traffic" /> : !data ? <Notice tone="bad">{FAILED}</Notice>
        : !data.started ? <Notice tone="plain">Nothing counted yet. Searches and clicks appear here as visitors make them. Yours don&apos;t count while you&apos;re signed in as admin.</Notice>
        : (
          <>
            <dl className="totals num">
              {([["Searches", num(data.searches)], ["Sent to airlines", num(data.toAirlines)], ["Sent to Google", num(data.toGoogle)],
                ["Clicks per 100", data.searches ? String(Math.round((data.toAirlines + data.toGoogle) / data.searches * 1000) / 10) : "0"]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
            </dl>
            <p className="meta">Since {dayLabel(data.since, { day: "numeric", month: "long", year: "numeric" })}. A return trip counts as two searches, one each way. Your own don&apos;t count while you&apos;re signed in as admin.</p>
            <h2>Where we send people</h2>
            {data.sites.length ? (
              <div className="sheet"><table>
                <thead><tr><th>Site</th><th className="r">Clicks</th></tr></thead>
                <tbody>{data.sites.map((s) => <tr key={s.site}><td>{s.logo ? <Airline logo={s.logo} name={s.name}>{s.name}</Airline> : s.name}</td><td className="r num">{num(s.clicks)}</td></tr>)}</tbody>
              </table></div>
            ) : <Notice tone="plain">No clicks in this period.</Notice>}
            <h2>Most searched routes</h2>
            {data.routes.length ? (
              <div className="sheet"><table>
                <thead><tr><th>Route</th><th className="r">Searches</th><th className="r">Clicks</th></tr></thead>
                <tbody>{data.routes.map((r) => <tr key={r.route}><td>{r.route.split("-").map(cityName).join(" to ")}</td><td className="r num">{num(r.searches)}</td><td className="r num">{num(r.clicks)}</td></tr>)}</tbody>
              </table></div>
            ) : <Notice tone="plain">No searches in this period.</Notice>}
          </>
        )}
    </>
  );
}

const Airline = ({ logo, name, children }: { logo: string | null; name: string; children: React.ReactNode }) => (
  <span className="logo"><span className="tile"><AirlineLogo logo={logo} name={name} className="h-full max-h-7 w-full" /></span><span>{children}</span></span>
);

const NO_FILTER = { airline: "", origin: "", destination: "" };
const PER_PAGE = 50;

function Flights() {
  const [typed, setTyped] = useState(NO_FILTER);
  const [filter, setFilter] = useState(NO_FILTER);
  const [page, setPage] = useState(1);
  const [note, setNote] = useState<{ tone: "plain" | "good" | "bad"; text: string } | null>(null);
  const params = new URLSearchParams({ page: String(page), limit: String(PER_PAGE) });
  for (const [k, v] of Object.entries(filter)) if (v.trim()) params.set(k, v.trim());
  const { data, loading, reload } = useLoad<{ flights: FlightRow[]; total: number }>(`/api/admin/flights?${params}`);
  const total = data?.total ?? 0, pages = Math.max(1, Math.ceil(total / PER_PAGE));

  const removeOld = async () => {
    if (!confirm("Delete every flight that has already left? This can't be undone.")) return;
    try {
      const res = await fetch("/api/admin/flights", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ olderThan: new Date().toISOString() }),
      });
      const done = await res.json();
      if (!res.ok) throw new Error(done.error);
      setNote({ tone: "good", text: `Deleted ${done.deleted} past flights.` });
      reload();
    } catch { setNote({ tone: "bad", text: "We couldn't delete the past flights." }); }
  };

  const importFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target, file = input.files?.[0];
    if (!file) return;
    setNote({ tone: "plain", text: `Reading ${file.name}` });
    try {
      const text = await file.text();
      const flights = file.name.endsWith(".csv") ? fromCsv(text) : JSON.parse(text);
      setNote({ tone: "plain", text: `Importing ${flights.length} flights` });
      const res = await fetch("/api/admin/import-flights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ flights, replaceExisting: true }),
      });
      const done = await res.json();
      if (!res.ok) throw new Error(done.error);
      setNote({ tone: done.totalErrors ? "bad" : "good", text: `Imported ${done.imported}, updated ${done.updated}, ${done.totalErrors} failed.` });
      reload();
    } catch (err) {
      setNote({ tone: "bad", text: `Import stopped: ${err instanceof Error ? err.message : "unknown error"}` });
    } finally { input.value = ""; } // so the same file can be picked again
  };

  return (
    <>
      <div className="acts">
        <label className="bk quiet file">Import CSV or JSON<input type="file" accept=".csv,.json" onChange={importFile} /></label>
        <button type="button" className="bk quiet" onClick={() => window.open("/api/admin/import-flights", "_blank")}>Export CSV</button>
        <button type="button" className="bk quiet danger" onClick={removeOld}>Delete past flights</button>
      </div>
      <details className="meta"><summary>Columns an import file needs</summary>flightNumber, airlineName, originCode, destinationCode, departureTime, arrivalTime, price, aircraft, availableSeats</details>
      {note && <Notice tone={note.tone}>{note.text}</Notice>}

      <form className="acts" onSubmit={(e) => { e.preventDefault(); setPage(1); setFilter(typed); }}>
        <input className="field wide" aria-label="Airline" placeholder="Airline" value={typed.airline} onChange={(e) => setTyped({ ...typed, airline: e.target.value })} />
        <input className="field" aria-label="From airport code" placeholder="From, like LOS" maxLength={3} value={typed.origin} onChange={(e) => setTyped({ ...typed, origin: e.target.value.toUpperCase() })} />
        <input className="field" aria-label="To airport code" placeholder="To, like ABV" maxLength={3} value={typed.destination} onChange={(e) => setTyped({ ...typed, destination: e.target.value.toUpperCase() })} />
        <button type="submit" className="bk">Filter</button>
      </form>

      {loading ? <Loading what="flights" /> : !data ? <Notice tone="bad">{FAILED}</Notice> : !data.flights.length ? <div className="empty"><h2>No flights found</h2><p>Try a different airline or airport.</p></div> : (
        <>
          <div className="sheet">
            <table>
              <thead><tr><th>Flight</th><th>Route</th><th>Leaves</th><th>Lands</th><th className="r">Fare</th><th className="r">Seats</th><th>Status</th></tr></thead>
              <tbody>
                {data.flights.map((f) => (
                  <tr key={f.id}>
                    <td><Airline logo={f.airline.logo} name={f.airline.name}><b>{f.flightNumber}</b><small>{f.airline.name}</small></Airline></td>
                    <td className="nb">{f.origin.code} to {f.destination.code}</td>
                    <td className="nb num">{when(f.departureTime)}</td><td className="nb num">{when(f.arrivalTime)}</td>
                    <td className="r num">{naira(f.price)}</td><td className="r num">{f.availableSeats}</td>
                    <td><Tag tone={f.status === "scheduled" ? "good" : f.status === "cancelled" ? "bad" : "plain"}>{f.status.charAt(0).toUpperCase() + f.status.slice(1)}</Tag></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="acts">
            <button type="button" className="bk quiet" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <button type="button" className="bk quiet" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
            <span className="count num">Page {page} of {pages.toLocaleString("en-NG")}, {total.toLocaleString("en-NG")} flights</span>
          </div>
        </>
      )}
    </>
  );
}

function fromCsv(text: string) {
  const [head, ...lines] = text.split("\n").filter(Boolean).map((l) => l.split(",").map((v) => v.replace(/"/g, "").trim()));
  return lines.map((vals) => {
    const row: Record<string, string | undefined> = Object.fromEntries(head.map((h, i) => [h, vals[i]]));
    return {
      flightNumber: row.flightNumber, airlineName: row.airlineName, originCode: row.originCode, destinationCode: row.destinationCode,
      departureTime: row.departureTime, arrivalTime: row.arrivalTime, price: parseFloat(row.price ?? ""),
      aircraft: row.aircraft || undefined, availableSeats: row.availableSeats ? parseInt(row.availableSeats) : undefined,
    };
  });
}

function Bookings() {
  const [typed, setTyped] = useState("");
  const [query, setQuery] = useState({ search: "", status: "all" });
  const [status, setStatus] = useState("all");
  const [error, setError] = useState("");
  const params = new URLSearchParams();
  if (query.search) params.set("search", query.search);
  if (query.status !== "all") params.set("status", query.status);
  const { data, loading, reload } = useLoad<{ bookings: Booking[] }>(`/api/admin/bookings?${params}`);

  const cancel = async (b: Booking) => {
    if (!confirm(`Cancel booking ${b.bookingReference}?`)) return;
    setError("");
    try {
      const res = await fetch("/api/bookings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: b.id, action: "cancel" }),
      });
      if (!res.ok) throw new Error();
      reload();
    } catch { setError(`We couldn't cancel ${b.bookingReference}.`); }
  };

  return (
    <>
      <form className="acts" onSubmit={(e) => { e.preventDefault(); setQuery({ search: typed.trim(), status }); }}>
        <input className="field wide" aria-label="Search bookings" placeholder="Reference, name or email" value={typed} onChange={(e) => setTyped(e.target.value)} />
        <select className="field" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="all">Any status</option><option value="confirmed">Confirmed</option><option value="cancelled">Cancelled</option></select>
        <button type="submit" className="bk">Search</button>
      </form>
      {error && <Notice tone="bad">{error}</Notice>}
      {loading ? <Loading what="bookings" /> : !data ? <Notice tone="bad">{FAILED}</Notice> : !data.bookings?.length ? <div className="empty"><h2>No bookings found</h2></div> : (
        <div className="sheet">
          <table>
            <thead><tr><th>Booking</th><th>Traveller</th><th>Route</th><th>Booked</th><th className="r">Total</th><th>Status</th><th><span className="sr-only">Action</span></th></tr></thead>
            <tbody>
              {data.bookings.map((b) => {
                const state = bookingState(b);
                return (
                  <tr key={b.id}>
                    <td className="nb"><b>{b.bookingReference}</b></td>
                    <td>{b.passengerName}{b.passengers > 1 && ` and ${b.passengers - 1} more`}<br /><span className="meta">{b.passengerEmail}</span></td>
                    <td className="nb">{b.legs.length ? `${b.legs[0].flight.origin.code} to ${b.legs.at(-1)!.flight.destination.code}` : "None"}</td>
                    <td className="nb">{dayLabel(lagosDay(b.createdAt))}</td><td className="r num">{naira(b.totalPrice)}</td>
                    <td><Tag tone={state.tone}>{state.label}</Tag></td>
                    <td>{b.status !== "cancelled" && <button type="button" className="bk quiet danger" onClick={() => cancel(b)} aria-label={`Cancel booking ${b.bookingReference}`}>Cancel</button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Users() {
  const { data, loading } = useLoad<User[]>("/api/admin/users");
  if (loading) return <Loading what="users" />;
  if (!data) return <Notice tone="bad">{FAILED}</Notice>;
  if (!data.length) return <div className="empty"><h2>No users yet</h2></div>;
  return (
    <div className="sheet">
      <table>
        <thead><tr><th>Name</th><th>Email</th><th>Account type</th><th className="r">Bookings</th><th>Joined</th></tr></thead>
        <tbody>
          {data.map((u) => (
            <tr key={u.id}><td><b>{u.name || "No name"}</b></td><td>{u.email}</td><td><Tag tone="plain">{u.role === "admin" ? "Admin" : "Traveller"}</Tag></td><td className="r num">{u._count.bookings}</td><td className="nb">{dayLabel(lagosDay(u.createdAt), { day: "numeric", month: "short", year: "numeric" })}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
