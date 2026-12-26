// Which price stands for a flight: the airline's own fare wins, and a Google Flights fare
// (converted from US dollars, sometimes lower than what the airline charges) is only an estimate.
interface Priced { fares?: { source: "google" | "airline"; price: number; checkedAt?: string | null; cabin?: string }[] }
export interface ShownFare { price: number; confirmed: boolean; checkedAt: string | null; google: number | null; cabin?: string }

export function shownFare(f: Priced): ShownFare | null {
  const airline = f.fares?.find((x) => x.source === "airline"), google = f.fares?.find((x) => x.source === "google");
  const main = airline ?? google;
  return main ? { price: main.price, confirmed: !!airline, checkedAt: main.checkedAt ?? null, google: airline && google ? google.price : null, ...(main.cabin && { cabin: main.cabin }) } : null;
}
