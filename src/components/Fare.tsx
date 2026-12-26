import { naira } from "@/lib/trip";

/** Where a fare comes from, drawn like the results chart: solid = the airline's own, ring = Google estimate. */
export const FareMark = ({ confirmed }: { confirmed: boolean }) => <span className={`mk${confirmed ? "" : " hollow"}`} aria-hidden="true" />;

export function Fare({ price, confirmed }: { price: number; confirmed: boolean }) {
  return <span className="ft"><FareMark confirmed={confirmed} />{naira(price)}{!confirmed && <span className="sr-only">, Google estimate</span>}</span>;
}

/** Explains the marks. Shows only the kinds that are on the page. */
export function FareKey({ fares }: { fares: { confirmed: boolean }[] }) {
  return (
    <span className="key">
      {fares.some((f) => f.confirmed) && <span><FareMark confirmed />Airline&apos;s own fare</span>}
      {fares.some((f) => !f.confirmed) && <span><FareMark confirmed={false} />Google estimate, the airline may charge more</span>}
    </span>
  );
}
