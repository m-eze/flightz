"use client";

import { useEffect, useRef, useState } from "react";

export interface Dot { id: string; hour: number; price: number; confirmed: boolean; dimmed: boolean }

/** A day of flights by departure time and price. Taps go to the nearest dot. */
export default function DayChart({ dots, best, hot, onHover, onPick, label }: {
  dots: Dot[]; best: { id: string; text: string } | null; hot: string | null;
  onHover: (id: string | null) => void; onPick: (id: string) => void; label: string;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [{ w, h }, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!ref.current) return;
    const size = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    size.observe(ref.current);
    return () => size.disconnect();
  }, []);

  const L = 56, R = 14, T = 18, B = 30;
  const prices = dots.map((d) => d.price), hours = dots.map((d) => d.hour);
  const lo = Math.min(...prices), hi = Math.max(...prices), room = Math.max((hi - lo) * 0.18, 8000);
  const y0 = lo - room, y1 = hi + room * 0.4, t0 = Math.min(...hours) - 0.6, t1 = Math.max(...hours) + 0.6;
  const x = (t: number) => L + ((t - t0) / (t1 - t0)) * (w - L - R), y = (p: number) => h - B - ((p - y0) / (y1 - y0)) * (h - B - T);
  const step = [10e3, 20e3, 50e3, 100e3, 200e3, 500e3].find((s) => (y1 - y0) / s <= 4.5) ?? 1e6;
  const lines: number[] = [];
  for (let p = Math.ceil(y0 / step) * step; p <= y1; p += step) lines.push(p);
  const every = [1, 2, 3, 4, 6].find((n) => (t1 - t0) / n <= w / 85) ?? 6;
  const times: number[] = [];
  for (let t = Math.ceil(t0 / every) * every; t <= t1; t += every) times.push(t);

  const nearest = (e: React.MouseEvent<SVGSVGElement>, reach: number) => {
    const box = e.currentTarget.getBoundingClientRect(), px = e.clientX - box.left, py = e.clientY - box.top;
    const [near] = dots.map((d) => ({ d, far: Math.hypot(x(d.hour) - px, y(d.price) - py) })).sort((a, b) => a.far - b.far);
    return near && near.far <= reach ? near.d.id : null;
  };
  const star = best && dots.find((d) => d.id === best.id);
  const half = best ? best.text.length * 4.2 : 0;

  return (
    <svg ref={ref} className="chart" role="img" aria-label={label}
      onMouseMove={(e) => onHover(nearest(e, 24))} onMouseLeave={() => onHover(null)}
      onClick={(e) => { const id = nearest(e, 34); if (id) onPick(id); }}>
      {w > 0 && (
        <>
          {lines.map((p) => <g key={p}><path className="grid" d={`M${L} ${y(p)}H${w - R}`} /><text x="0" y={y(p) + 4}>₦{p / 1000}k</text></g>)}
          {times.map((t) => <text key={t} x={x(t)} y={h - 6} textAnchor="middle">{String(t).padStart(2, "0")}:00</text>)}
          {[...dots].sort((a, b) => +(a.id === hot) - +(b.id === hot)).map((d) => (
            <circle key={d.id} cx={x(d.hour)} cy={y(d.price)} r={d.id === hot ? 11 : 8} className={`${d.confirmed ? "" : "est"}${d.id === hot ? " hot" : ""}${d.dimmed ? " off" : ""}`} />
          ))}
          {best && star && <text className="best" x={Math.min(Math.max(x(star.hour), L + half), w - R - half)} y={y(star.price) + 25} textAnchor="middle">{best.text}</text>}
        </>
      )}
    </svg>
  );
}
