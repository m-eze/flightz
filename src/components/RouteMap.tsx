"use client";

import { memo, useEffect, useRef } from "react";
import { AIRPORTS, BORDER } from "@/lib/nigeria";
import { PLANE } from "@/components/Logo";

const X = (lon: number) => +((lon - 2.6) * 79).toFixed(1), Y = (lat: number) => +((14 - lat) * 80).toFixed(1);
const at = (c: string) => [X(AIRPORTS[c].lon), Y(AIRPORTS[c].lat)] as const;
const OUTLINE = BORDER.map(([lon, lat]) => `${X(lon)},${Y(lat)}`).join(" ");

function arc(a: string, b: string, back = false) {
  const [x1, y1] = at(a), [x2, y2] = at(b), dx = x2 - x1, dy = y2 - y1, s = dx >= 0 ? 1 : -1;
  const c = `${((x1 + x2) / 2 + dy * 0.24 * s).toFixed(1)} ${((y1 + y2) / 2 - dx * 0.24 * s).toFixed(1)}`;
  return `M${x1} ${y1}Q${c} ${x2} ${y2}${back ? `Q${c} ${x1} ${y1}` : ""}`;
}

// Routes flown in the background, with how long each plane takes to cross.
const TRAFFIC: [string, string, number][] = [["LOS", "PHC", 9], ["LOS", "ENU", 8], ["ABV", "KAN", 7], ["ABV", "MIU", 12], ["ABV", "YOL", 11], ["SKO", "ABV", 10], ["CBQ", "ABV", 9], ["KAN", "LOS", 15]];
const LABEL_LEFT = new Set(["PHC", "ILR", "IBA", "QRW", "BNI", "ABB", "AKR"]);
const LABEL_DY: Record<string, number> = { CBQ: 26, LOS: 30 };

// Adire squares, clipped to the border.
const Cloth = memo(function Cloth() {
  return (
    <>
      <defs>
        <clipPath id="ng"><polygon points={OUTLINE} /></clipPath>
        <g id="ad0"><circle r="30" /><circle r="20" /><circle r="10" /></g>
        <g id="ad1"><path d="M-32-32 32 32M32-32-32 32M0-34V34M-34 0H34" /><circle r="9" /></g>
        <path id="ad2" d="M-30 0C-12-30 12-30 30 0 12 30-12 30-30 0zM-30 0H30M-12-14V14M12-14V14" />
        <path id="ad3" d="M-32-24l16 12 16-12 16 12 16-12M-32 0l16 12L0 0l16 12L32 0M-32 24l16 12L0 24l16 12 16-12" />
        <g id="ad4"><path d="M-26-26h52v52h-52zM-14-14h28v28h-28z" /><circle r="4" /></g>
        <path id="ad5" d="M0 34V-8M0 10C-24 10-26-10-26-20-8-20 0-8 0 10zM0 2c0-20 10-30 26-32 0 18-6 30-26 32z" />
      </defs>
      <polygon points={OUTLINE} transform="translate(9 14)" fill="#0f0b4a" />
      <polygon className="land" points={OUTLINE} />
      <g clipPath="url(#ng)" fill="none" stroke="#c9c5ff" strokeWidth="3" strokeOpacity=".3">
        {Array.from({ length: 120 }, (_, i) => { const c = i % 12, r = (i / 12) | 0; return <use key={i} href={`#ad${(c * 5 + r * 7 + ((c * r) % 3)) % 6}`} x={c * 82 + 38} y={r * 82 + 36} />; })}
        <path strokeWidth="2" strokeOpacity=".45" d={Array.from({ length: 13 }, (_, i) => `M${i * 82 - 3} 0V800M0 ${i * 82 - 5}H980`).join("")} />
      </g>
      <polygon className="edge" points={OUTLINE} />
      {TRAFFIC.map(([a, b, dur], i) => (
        <g key={a + b}>
          <path className="route" d={arc(a, b)} />
          <path className="plane" d={PLANE}><animateMotion dur={`${dur}s`} begin={`-${(i * 1.7).toFixed(1)}s`} repeatCount="indefinite" rotate="auto" path={arc(a, b)} /></path>
        </g>
      ))}
    </>
  );
});

export default function RouteMap({ routes, chosen, back, onCity }: {
  routes: [string, string][]; chosen: string[]; back: boolean; onCity: (code: string) => void;
}) {
  const ref = useRef<SVGSVGElement>(null);
  // Don't spend battery on planes nobody can see.
  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const seen = new IntersectionObserver(([e]) => (e.isIntersecting ? svg.unpauseAnimations() : svg.pauseAnimations()));
    seen.observe(svg);
    return () => seen.disconnect();
  }, []);

  // A tap picks the nearest city, so small dots are easy to hit on a phone.
  const tap = (e: React.MouseEvent<SVGSVGElement>) => {
    const m = e.currentTarget.getScreenCTM();
    if (!m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const [code, d] = Object.keys(AIRPORTS).map((c): [string, number] => [c, Math.hypot(at(c)[0] - p.x, at(c)[1] - p.y)]).sort((a, b) => a[1] - b[1])[0];
    if (d < 75) onCity(code);
  };

  return (
    <svg ref={ref} className="map" viewBox="-20 0 1010 800" role="group" aria-label="Map of Nigeria. Choose a departure city, then a destination." onClick={tap}>
      <Cloth />
      {routes.map(([a, b], i) => <path key={`${i}${a}${b}`} className="pick" pathLength={1} d={arc(a, b)} />)}
      {Object.entries(AIRPORTS).sort((a, b) => +!!a[1].major - +!!b[1].major).map(([code, a]) => {
        const on = chosen.includes(code), left = LABEL_LEFT.has(code);
        return (
          <g key={code} className={`city${on ? " on" : ""}${a.major ? "" : " minor"}`} tabIndex={0} role="button" aria-label={a.city} aria-pressed={on}
            transform={`translate(${at(code).join(" ")})`}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onCity(code); } }}>
            <circle r="24" fill="transparent" />
            <circle className="dot" r={on ? 12 : a.major ? 8 : 5.5} />
            <text x={left ? -17 : 17} y={LABEL_DY[code] ?? 8} textAnchor={left ? "end" : "start"}>{a.city}</text>
          </g>
        );
      })}
      {routes.map(([a, b], i) => (
        <g key={`p${i}${a}${b}${back}`}>
          <animateMotion dur={back ? "7s" : "3.6s"} repeatCount="indefinite" rotate="auto" path={arc(a, b, back)} />
          <path className="plane big" d={PLANE} transform="scale(1.7)" />
        </g>
      ))}
    </svg>
  );
}
