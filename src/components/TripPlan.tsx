import { Fare } from "@/components/Fare";
import { shownFare } from "@/lib/fares";
import { leavesTooEarly, tripTotal, type Picks } from "@/lib/picks";
import { shortName, type Flight } from "@/lib/search";
import { clock, dayLabel, naira, type Leg } from "@/lib/trip";

/** Return and multi-city trips: the flight chosen for each part, and what they cost together. */
export default function TripPlan({ ref, legs, picks, flights, loading, at, pax, onOpen, onDrop, onBook }: {
  ref: React.Ref<HTMLElement>; legs: (Leg & { label: string })[]; picks: Picks; flights: (Flight | null)[]; loading: boolean[]; at: number; pax: number;
  onOpen: (i: number) => void; onDrop: (i: number) => void; onBook: (i: number) => void;
}) {
  const sum = tripTotal(flights, pax), all = sum.chosen === legs.length;
  const notes = [
    sum.estimate && "This total includes a Google estimate, so the airline may charge more.",
    sum.unpriced > 0 && `${sum.unpriced === 1 ? "One flight has" : `${sum.unpriced} flights have`} no fare yet, so ${sum.unpriced === 1 ? "it isn't" : "they aren't"} in this total.`,
  ].filter(Boolean);
  return (
    <section className="plan" ref={ref} tabIndex={-1} aria-labelledby="plan-title">
      <h2 id="plan-title">{all ? "Your trip" : `Choose ${legs[at].label}`}</h2>
      <ol>
        {legs.map((l, i) => {
          const f = flights[i], fare = f && shownFare(f);
          return (
            <li key={i}>
              <div className="what">
                <b>{l.label}</b>
                {f ? <span className="num">{dayLabel(l.date)}, {clock(f.departureTime)} to {clock(f.arrivalTime)}, {shortName(f.airline.name)} {f.flightNumber}</span>
                  : <span>{dayLabel(l.date)}, {picks[i] ? (loading[i] ? `finding ${picks[i]}` : `${picks[i]} isn't in the results any more`) : "not chosen yet"}</span>}
                {leavesTooEarly(flights, i) && <span className="clash" role="alert">This leaves before your flight ahead of it lands. Choose a later one.</span>}
              </div>
              {f && <span className="cost num">{fare ? <Fare price={fare.price} confirmed={fare.confirmed} /> : "No fare yet"}{fare && (pax > 1 || fare.cabin) && <small>{[fare.cabin && `${fare.cabin} seat`, pax > 1 && "per person"].filter(Boolean).join(", ")}</small>}</span>}
              <div className="acts">
                {f ? <><button type="button" className="bk quiet" onClick={() => onDrop(i)} aria-label={`Change ${l.label}`}>Change</button><button type="button" className="bk" onClick={() => onBook(i)} aria-label={`Book ${f.flightNumber}, ${l.label}`}>Book</button></>
                  : i !== at && <button type="button" className="bk quiet" onClick={() => onOpen(i)} aria-label={`Choose ${l.label}`}>Choose</button>}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="sum" role="status">
        {sum.chosen > 0 && <p className="num"><b>{sum.priced ? naira(sum.total) : "No fares yet"}</b> {sum.priced > 0 && `${all ? "for the trip" : "so far"}, ${pax === 1 ? "1 traveller" : `${pax} travellers`}`}</p>}
        {notes.map((n) => <p key={String(n)} className="meta">{n}</p>)}
        {all && <p className="meta">Each flight is a separate booking on the airline&apos;s own site.</p>}
      </div>
    </section>
  );
}
