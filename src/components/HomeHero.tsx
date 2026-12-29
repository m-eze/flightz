"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import RouteMap from "@/components/RouteMap";
import TripSearch from "@/components/TripSearch";
import { useToday } from "@/components/useToday";
import { cityName } from "@/lib/nigeria";
import { MAX_LEGS, addDays, naira, queryToUrl, type Query } from "@/lib/trip";

export interface RouteFare { price: number; date: string; confirmed: boolean }

export default function HomeHero({ renderedOn, airlines, fares }: { renderedOn: string; airlines: number; fares: Record<string, RouteFare> }) {
  const router = useRouter();
  const today = useToday(renderedOn);
  const [draft, setDraft] = useState<Query>({ trip: "oneway", from: "LOS", to: "ABV", depart: "", ret: "", pax: 1, legs: [] });
  const [picking, setPicking] = useState(false); // departure tapped, waiting for the destination
  // Start on tomorrow until a date is chosen.
  const q = { ...draft, depart: draft.depart || addDays(today, 1) };
  const change = (next: Query) => { setPicking(false); setDraft(next); };

  const tap = (code: string) => {
    if (q.trip === "multistop") {
      const legs = q.legs.map((l) => ({ ...l }));
      const open = legs.findIndex((l) => !l.from || !l.to);
      if (open < 0) {
        const last = legs.at(-1)!;
        if (legs.length < MAX_LEGS && last.to !== code) legs.push({ from: last.to, to: code, date: "" });
      } else if (!legs[open].from) legs[open].from = code;
      else if (legs[open].from !== code) {
        legs[open].to = code;
        if (legs[open + 1] && !legs[open + 1].from) legs[open + 1].from = code;
      }
      setDraft({ ...q, legs });
    } else if (!picking) {
      setPicking(true);
      setDraft({ ...q, from: code, to: code === q.to ? q.from : q.to });
    } else if (code !== q.from) {
      setPicking(false);
      setDraft({ ...q, to: code });
    }
  };

  const routes: [string, string][] = q.trip === "multistop"
    ? q.legs.filter((l) => l.from && l.to && l.from !== l.to).map((l) => [l.from, l.to])
    : q.from && q.to && !picking ? [[q.from, q.to]] : [];
  const chosen = q.trip === "multistop" ? q.legs.flatMap((l) => [l.from, l.to]) : picking ? [q.from] : [q.from, q.to];
  const fare = fares[`${q.from}-${q.to}`];

  return (
    <div className="nf-in hero">
      <div>
        <h1>Where in Nigeria are you flying?</h1>
        <p className="say">Check fares on {airlines > 1 ? `${airlines} airlines` : "Nigerian airlines"} at once. When you find a flight you like, you book it with the airline.</p>
        <TripSearch id="search" value={q} today={today} onChange={change} onSearch={(v) => router.push(queryToUrl(v))} />
      </div>
      <div>
        <RouteMap routes={routes} chosen={chosen} back={q.trip === "return"} onCity={tap} />
        <p className="hint" aria-live="polite">
          {q.trip === "multistop" ? "Tap cities in the order you'll visit them."
            : picking ? <>Leaving <b>{cityName(q.from)}</b>. Now tap where you&apos;re going.</>
            : routes.length ? <><b>{cityName(q.from)} to {cityName(q.to)}</b>{fare && <>, from <b>{naira(fare.price)}</b> one way{fare.confirmed ? "" : " on Google Flights"}</>}. Tap any two cities to change it.</>
            : "Tap two cities to choose your route."}
        </p>
      </div>
    </div>
  );
}
