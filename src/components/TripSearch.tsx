"use client";

import { useState } from "react";
import { AIRPORT_OPTIONS } from "@/lib/nigeria";
import { MAX_LEGS, addDays, checkQuery, type Leg, type Query, type TripType } from "@/lib/trip";

const KINDS: [TripType, string][] = [["oneway", "One way"], ["return", "Return"], ["multistop", "Multi-city"]];

/** Change the kind of trip, carrying over what's already filled in. */
function switchKind(q: Query, trip: TripType): Query {
  if (trip === q.trip) return q;
  if (trip === "multistop") return { ...q, trip, legs: [{ from: q.from, to: q.to, date: q.depart }, { from: q.to, to: "", date: "" }] };
  const base = q.trip === "multistop" && q.legs[0] ? { ...q, from: q.legs[0].from, to: q.legs[0].to, depart: q.legs[0].date || q.depart } : q;
  return { ...base, trip, ret: trip === "return" && (!q.ret || q.ret < base.depart) && base.depart ? addDays(base.depart, 2) : q.ret };
}

function City({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label>
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose</option>
        {AIRPORT_OPTIONS.map((a) => <option key={a.code} value={a.code}>{a.city}</option>)}
      </select>
    </label>
  );
}
function Day({ label, value, min, onChange, className }: { label: string; value: string; min: string; onChange: (v: string) => void; className?: string }) {
  return <label className={className}><span>{label}</span><input type="date" value={value} min={min} onChange={(e) => onChange(e.target.value)} /></label>;
}

export default function TripSearch({ value: q, onChange, onSearch, today, id }: {
  value: Query; onChange: (q: Query) => void; onSearch: (q: Query) => void; today: string; id?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState(0);
  const set = (part: Partial<Query>) => { setError(null); onChange({ ...q, ...part }); };
  const setLeg = (i: number, part: Partial<Leg>) => set({ legs: q.legs.map((l, j) => (j === i ? { ...l, ...part } : l)) });
  const pax = (
    <label>
      <span>Travellers</span>
      <select value={q.pax} onChange={(e) => set({ pax: +e.target.value })}>
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <option key={n}>{n}</option>)}
      </select>
    </label>
  );

  return (
    <form id={id} className="search" noValidate onSubmit={(e) => {
      e.preventDefault();
      const problem = checkQuery(q);
      setError(problem);
      if (!problem) onSearch(q);
    }}>
      <div className="kinds" role="group" aria-label="Kind of trip">
        {KINDS.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={q.trip === k} onClick={() => { setError(null); onChange(switchKind(q, k)); }}>{label}</button>
        ))}
      </div>

      {q.trip === "multistop" ? (
        <>
          {q.legs.map((l, i) => (
            <div key={i} className="row leg" role="group" aria-label={`Flight ${i + 1}`}>
              <City label={`${i + 1}. From`} value={l.from} onChange={(from) => setLeg(i, { from })} />
              <City label="To" value={l.to} onChange={(to) => setLeg(i, { to })} />
              <Day className="when" label="Date" value={l.date} min={(i > 0 && q.legs[i - 1].date) || today} onChange={(date) => setLeg(i, { date })} />
              {q.legs.length > 2 ? <button type="button" className="cut" aria-label={`Remove flight ${i + 1}`} onClick={() => set({ legs: q.legs.filter((_, j) => j !== i) })}>×</button> : <span />}
            </div>
          ))}
          <div className="more">
            <button type="button" disabled={q.legs.length >= MAX_LEGS} onClick={() => set({ legs: [...q.legs, { from: q.legs.at(-1)?.to ?? "", to: "", date: "" }] })}>
              {q.legs.length >= MAX_LEGS ? `${MAX_LEGS} flights at most` : "Add a flight"}
            </button>
            {pax}
          </div>
        </>
      ) : (
        <>
          <div className="row pair">
            <City label="From" value={q.from} onChange={(from) => set({ from, to: from === q.to ? q.from : q.to })} />
            <button type="button" className="swap" aria-label="Swap cities" style={{ transform: `rotate(${turns * 180}deg)` }}
              onClick={() => { setTurns(turns + 1); set({ from: q.to, to: q.from }); }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="#251c9c" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h15l-4-4M20 16H5l4 4" /></svg>
            </button>
            <City label="To" value={q.to} onChange={(to) => set({ to, from: to === q.from ? q.to : q.from })} />
          </div>
          <div className={`row ${q.trip === "return" ? "three" : "two"}`}>
            <Day label="Leaving" value={q.depart} min={today} onChange={(depart) => set({ depart, ret: q.ret && q.ret < depart ? depart : q.ret })} />
            {q.trip === "return" && <Day label="Coming back" value={q.ret} min={q.depart || today} onChange={(ret) => set({ ret })} />}
            {pax}
          </div>
        </>
      )}
      {error && <p className="err" role="alert">{error}</p>}
      <button className="go">Show flights</button>
    </form>
  );
}
