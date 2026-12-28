"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import TripSearch from "@/components/TripSearch";
import { useToday } from "@/components/useToday";
import { addDays, queryToUrl, type Query } from "@/lib/trip";

/** The search form on a route page, already filled in with its two cities. */
export default function RouteSearch({ from, to, renderedOn }: { from: string; to: string; renderedOn: string }) {
  const router = useRouter(), today = useToday(renderedOn);
  const [draft, setDraft] = useState<Query>({ trip: "oneway", from, to, depart: "", ret: "", pax: 1, legs: [] });
  // Start on tomorrow until a date is chosen.
  return <TripSearch value={{ ...draft, depart: draft.depart || addDays(today, 1) }} today={today} onChange={setDraft} onSearch={(q) => router.push(queryToUrl(q))} />;
}
