"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Fare } from "@/components/Fare";
import { naira } from "@/lib/trip";

export interface BoardRow { no: string; airline: string; time: string; price: number; confirmed: boolean; href: string }

/** Airport-style departures board: the times flip into place when it scrolls into view. */
export default function FlightBoard({ rows }: { rows: BoardRow[] }) {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const cells = [...el.querySelectorAll("i")], final = cells.map((c) => c.textContent);
    const settle = () => cells.forEach((c, n) => { c.textContent = final[n]; });
    let timer: ReturnType<typeof setInterval> | undefined;
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      seen.disconnect();
      let tick = 0;
      timer = setInterval(() => {
        tick++;
        let busy = false;
        cells.forEach((c, n) => {
          const stop = 4 + (n % 5) + (n / 5) * 1.4;
          if (final[n] === ":" || tick >= stop) c.textContent = final[n];
          else { busy = true; c.textContent = String((Math.random() * 10) | 0); }
        });
        if (!busy) clearInterval(timer);
      }, 55);
    }, { threshold: 0.3 });
    seen.observe(el);
    return () => { seen.disconnect(); clearInterval(timer); settle(); };
  }, []);

  return (
    <ul ref={ref}>
      {rows.map((r) => (
        <li key={r.no + r.time}>
          <Link className="flap" href={r.href} aria-label={`${r.time}, ${r.airline} ${r.no}, ${naira(r.price)}${r.confirmed ? "" : ", Google estimate"}`}>
            <span className="t" aria-hidden="true">{[...r.time].map((c, i) => <i key={i}>{c}</i>)}</span>
            <span>{r.airline}</span><span className="no">{r.no}</span><span className="fare"><Fare price={r.price} confirmed={r.confirmed} /></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
