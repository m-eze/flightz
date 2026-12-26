"use client";

import { useState } from "react";
import { Loading, Notice, Tag } from "@/components/Page";
import { bookBy, dealState, parseDeal, routeNames, travelDates, type DealState } from "@/lib/deals";
import { AIRPORT_OPTIONS, cityName } from "@/lib/nigeria";
import { addDays, lagosToday } from "@/lib/trip";
import { FAILED, useLoad } from "./useLoad";

interface Row {
  id: string; airlineId: string; airline: { name: string; logo: string | null };
  title: string; code: string | null; conditions: string; url: string; routes: string[];
  bookFrom: string; bookTo: string; flyFrom: string | null; flyTo: string | null; published: boolean;
  views: number; copies: number; clicks: number;
}
interface Form {
  id?: string; airlineId: string; title: string; code: string; conditions: string; url: string; routes: string[];
  bookFrom: string; bookTo: string; flyFrom: string; flyTo: string; published: boolean;
}

const TONE: Record<DealState, "good" | "warn" | "plain"> = { Live: "good", Scheduled: "warn", Draft: "plain", Ended: "plain" };
const blank = (): Form => ({ airlineId: "", title: "", code: "", conditions: "", url: "", routes: [], bookFrom: lagosToday(), bookTo: addDays(lagosToday(), 14), flyFrom: "", flyTo: "", published: false });
const toForm = (d: Row): Form => ({
  id: d.id, airlineId: d.airlineId, title: d.title, code: d.code ?? "", conditions: d.conditions, url: d.url, routes: d.routes,
  bookFrom: d.bookFrom, bookTo: d.bookTo, flyFrom: d.flyFrom ?? "", flyTo: d.flyTo ?? "", published: d.published,
});

async function send(method: "POST" | "DELETE", body: unknown) {
  const res = await fetch("/api/admin/deals", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || "We couldn't save that. Try again.");
}
const say = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

export default function DealsTab() {
  const { data, loading, reload } = useLoad<{ deals: Row[]; airlines: { id: string; name: string }[] }>("/api/admin/deals");
  const [form, setForm] = useState<Form | null>(null);
  const [note, setNote] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const today = lagosToday();

  const act = async (work: () => Promise<void>, done: string) => {
    setNote(null);
    try { await work(); setNote({ tone: "good", text: done }); reload(); } catch (e) { setNote({ tone: "bad", text: say(e) }); }
  };
  const remove = (d: Row) => {
    if (confirm(`Delete "${d.title}" and its counts? This can't be undone. To stop showing it but keep the counts, take it down instead.`)) act(() => send("DELETE", { id: d.id }), `Deleted "${d.title}".`);
  };

  if (loading && !data) return <Loading what="deals" />;
  if (!data) return <Notice tone="bad">{FAILED}</Notice>;
  if (form) return (
    <DealForm key={form.id ?? "new"} start={form} airlines={data.airlines} onCancel={() => setForm(null)}
      onSaved={(text) => { setForm(null); setNote({ tone: "good", text }); reload(); }} />
  );
  return (
    <>
      <div className="acts"><button type="button" className="bk" onClick={() => { setNote(null); setForm(blank()); }}>Add a deal</button></div>
      {note && <Notice tone={note.tone}>{note.text}</Notice>}
      {!data.deals.length ? <div className="empty"><h2>No deals yet</h2><p>Add an offer an airline is running. It shows beside that airline&apos;s flights and on the home page.</p></div> : (
        <>
          <div className="sheet">
            <table>
              <thead><tr><th>Deal</th><th>Dates</th><th>Status</th><th className="r">Seen</th><th className="r">Copied</th><th className="r">Clicks</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {data.deals.map((d) => {
                  const state = dealState(d, today), names = routeNames(d.routes);
                  return (
                    <tr key={d.id}>
                      <td style={{ minWidth: 240 }}><b>{d.title}</b><br />{d.airline.name}{d.code && `, code ${d.code}`}<br />{names.length ? `${names[0]}${names.length > 1 ? ` and ${names.length - 1} more` : ""}` : "All its routes"}</td>
                      <td className="nb num">Book by {bookBy(d)}<br />Travel: {travelDates(d).replace(/^(From|Until|Any)/, (w) => w.toLowerCase())}</td>
                      <td><Tag tone={TONE[state]}>{state}</Tag></td>
                      <td className="r num">{d.views.toLocaleString("en-NG")}</td><td className="r num nb">{d.code ? d.copies.toLocaleString("en-NG") : "No code"}</td><td className="r num">{d.clicks.toLocaleString("en-NG")}</td>
                      <td><div className="acts tight">
                        <button type="button" className="bk quiet" aria-label={`Edit ${d.title}`} onClick={() => { setNote(null); setForm(toForm(d)); }}>Edit</button>
                        {state !== "Ended" && <button type="button" className="bk quiet" aria-label={`${d.published ? "Take down" : "Publish"} ${d.title}`} onClick={() => act(() => send("POST", { ...toForm(d), published: !d.published }), d.published ? `"${d.title}" is off the site.` : `"${d.title}" is published.`)}>{d.published ? "Take down" : "Publish"}</button>}
                        <button type="button" className="bk quiet danger" aria-label={`Delete ${d.title}`} onClick={() => remove(d)}>Delete</button>
                      </div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="meta">Seen counts a deal once each time a page showing it is opened. Clicks are people who went on to the airline from it. Your own don&apos;t count while you&apos;re signed in as admin.</p>
        </>
      )}
    </>
  );
}

function DealForm({ start, airlines, onCancel, onSaved }: { start: Form; airlines: { id: string; name: string }[]; onCancel: () => void; onSaved: (text: string) => void }) {
  const [f, setF] = useState(start);
  const [from, setFrom] = useState("LOS"), [to, setTo] = useState("ABV"), [both, setBoth] = useState(true);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const addRoute = () => setF({ ...f, routes: [...new Set([...f.routes, `${from}-${to}`, ...(both ? [`${to}-${from}`] : [])])] });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const checked = parseDeal(f); // same check as the server, without the wait
    if ("error" in checked) { setError(checked.error); return; }
    setBusy(true); setError("");
    try { await send("POST", f); onSaved(`Saved "${f.title.trim()}"${f.published ? "" : " as a draft"}.`); } catch (err) { setError(say(err)); setBusy(false); }
  };

  return (
    <form className="panel form" style={{ maxWidth: 760 }} onSubmit={save} onChange={() => error && setError("")} noValidate>
      <h2>{f.id ? "Edit deal" : "Add a deal"}</h2>
      <label><span>Airline</span><select className="field" value={f.airlineId} onChange={set("airlineId")}><option value="">Choose an airline</option>{airlines.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <label><span>Offer</span><input className="field" maxLength={60} value={f.title} onChange={set("title")} placeholder="15% off weekday flights" /><small>Up to 60 characters. Use the airline&apos;s own figures.</small></label>
      <label><span>Conditions</span><textarea className="field" maxLength={300} value={f.conditions} onChange={set("conditions")} placeholder="One-way economy fares, while seats last. Not refundable." /><small>{300 - f.conditions.length} characters left</small></label>
      <div className="two-up">
        <label><span>Promo code (optional)</span><input className="field" maxLength={20} autoCapitalize="characters" autoComplete="off" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></label>
        <label><span>Link to the airline&apos;s announcement</span><input className="field" type="url" inputMode="url" value={f.url} onChange={set("url")} placeholder="https://" /></label>
      </div>
      <fieldset className="form">
        <legend className="sr-only">Routes</legend>
        <div className="two-up">
          <label><span>From</span><select className="field" value={from} onChange={(e) => setFrom(e.target.value)}>{AIRPORT_OPTIONS.map((a) => <option key={a.code} value={a.code}>{a.city}</option>)}</select></label>
          <label><span>To</span><select className="field" value={to} onChange={(e) => setTo(e.target.value)}>{AIRPORT_OPTIONS.map((a) => <option key={a.code} value={a.code}>{a.city}</option>)}</select></label>
        </div>
        <div className="acts">
          <label className="tick"><input type="checkbox" checked={both} onChange={(e) => setBoth(e.target.checked)} />Both directions</label>
          <button type="button" className="bk quiet" disabled={from === to} onClick={addRoute}>Add route</button>
        </div>
        {f.routes.length ? (
          <div className="picked">{f.routes.map((r) => {
            const name = r.split("-").map(cityName).join(" to ");
            return <button key={r} type="button" className="chip" aria-label={`Remove ${name}`} onClick={() => setF({ ...f, routes: f.routes.filter((x) => x !== r) })}>{name} <span aria-hidden="true">×</span></button>;
          })}</div>
        ) : <p className="meta">No routes added, so the deal covers every route this airline flies.</p>}
      </fieldset>
      <div className="two-up">
        <label><span>First day to book</span><input className="field" type="date" value={f.bookFrom} onChange={set("bookFrom")} /></label>
        <label><span>Last day to book</span><input className="field" type="date" min={f.bookFrom} value={f.bookTo} onChange={set("bookTo")} /><small>It comes off the site after this day.</small></label>
        <label><span>First travel day (optional)</span><input className="field" type="date" value={f.flyFrom} onChange={set("flyFrom")} /></label>
        <label><span>Last travel day (optional)</span><input className="field" type="date" min={f.flyFrom || undefined} value={f.flyTo} onChange={set("flyTo")} /></label>
      </div>
      <label className="tick"><input type="checkbox" checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} />Show it on the site</label>
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="acts"><button type="submit" className="bk" disabled={busy}>{busy ? "Saving" : "Save deal"}</button><button type="button" className="bk quiet" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
