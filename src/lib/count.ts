// Anonymous usage totals: which routes are searched and which airline sites get opened.
export type CountEvent = { kind: "search"; from: string; to: string } | { kind: "click"; from: string; to: string; airline: { name: string; iata: string | null } | null };

/** Browser side. Never waits and never fails loudly: counting must not get in a traveller's way. */
export function count(e: CountEvent) {
  try { navigator.sendBeacon("/api/count", JSON.stringify(e)); } catch { /* not counted */ }
}
