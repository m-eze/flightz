import type { ReactNode } from "react";
import AirlineLogo from "@/components/AirlineLogo";
import { Hem } from "@/components/Logo";
import SiteFooter from "@/components/SiteFooter";
import { cityName } from "@/lib/nigeria";
import { clock, dayLabel, lagosDay } from "@/lib/trip";

/** Account and admin pages: dyed heading, content, footer. */
export function Page({ title, sub, top, children }: { title: ReactNode; sub?: ReactNode; top?: ReactNode; children: ReactNode }) {
  return (
    <main className="nf">
      <header className="dyed trip">
        <div className="nf-in"><div className="top"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div></div>{top}</div>
        <Hem onPage />
      </header>
      <div className="nf-in desk">{children}</div>
      <SiteFooter />
    </main>
  );
}

/** Sign in and register: a card on dyed cloth. */
export function Gate({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <main className="nf">
      <div className="dyed gate"><div className="card"><h1>{title}</h1><p>{sub}</p>{children}</div></div>
      <SiteFooter />
    </main>
  );
}

export type Tone = "good" | "bad" | "warn" | "plain";
export const Tag = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`state ${tone}`}>{children}</span>;
export const Notice = ({ tone, children }: { tone: Tone; children: ReactNode }) => <p className={`tell ${tone}`} role={tone === "bad" ? "alert" : "status"}>{children}</p>;
export const Loading = ({ what }: { what: string }) => <p className="loading" role="status"><i aria-hidden="true" />Loading {what}</p>;

export function bookingState(b: { status: string; paymentStatus: string }): { label: string; tone: Tone } {
  if (b.status === "cancelled") return { label: "Cancelled", tone: "bad" };
  return b.paymentStatus === "paid" ? { label: "Paid", tone: "good" } : { label: "Unpaid", tone: "warn" };
}

export const TRIP_NAMES: Record<string, string> = { oneway: "One way", return: "Return", multistop: "Multi-city" };
const LEG_NAMES: Record<string, string> = { outbound: "Going", inbound: "Coming back", return: "Coming back" };
export interface FlightLineInfo {
  flightNumber: string; departureTime: string; arrivalTime: string;
  airline: { name: string; logo?: string | null }; origin: { code: string }; destination: { code: string };
}

/** One booked flight on one line. */
export function FlightLine({ flight: f, leg, end }: { flight: FlightLineInfo; leg?: string; end?: ReactNode }) {
  return (
    <div className="line">
      <div className="who"><span className="tile"><AirlineLogo logo={f.airline.logo ?? null} name={f.airline.name} className="h-full max-h-8 w-full" /></span><span>{f.airline.name}, {f.flightNumber}{leg && <small>{LEG_NAMES[leg] ?? "Flight"}</small>}</span></div>
      <p className="num"><b>{clock(f.departureTime)}</b> {cityName(f.origin.code)} to {cityName(f.destination.code)} <b>{clock(f.arrivalTime)}</b></p>
      <p className="num when">{dayLabel(lagosDay(f.departureTime), { weekday: "short", day: "numeric", month: "short", year: "numeric" })}{end}</p>
    </div>
  );
}
