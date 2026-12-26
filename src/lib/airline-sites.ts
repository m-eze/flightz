// Official airline websites, for "book directly with the airline" links.
// Keyed by lower-case airline name (our names and Google's), with IATA codes as a fallback.
// All URLs checked to load (Dec 2026). Fares on the airline site are in naira and can
// differ from Google Flights, which we fetch in US dollars and convert.
const BY_NAME: Record<string, string> = {
  "air peace": "https://flyairpeace.com/",
  "arik air": "https://www.arikair.com/",
  "ibom air": "https://www.ibomair.com/",
  "enugu air": "https://enuguairlines.ng/",
  "green africa airways": "https://www.greenafrica.com/",
  "green africa": "https://www.greenafrica.com/",
  valuejet: "https://www.flyvaluejet.com/",
  "united nigeria airlines": "https://flyunitednigeria.com/",
  "united nigeria": "https://flyunitednigeria.com/",
  "aero contractors": "https://flyaero.com/",
  "aero nigeria": "https://flyaero.com/",
  "max air": "https://maxair.com.ng/",
  "rano air": "https://www.ranoair.com/",
  "overland airways": "https://www.overlandairways.com/",
};
const BY_IATA: Record<string, string> = {
  P4: BY_NAME["air peace"], W3: BY_NAME["arik air"], QI: BY_NAME["ibom air"], EE: BY_NAME["enugu air"],
  Q9: BY_NAME["green africa"], VK: BY_NAME.valuejet, U5: BY_NAME["united nigeria"], UN: BY_NAME["united nigeria"],
  N2: BY_NAME["aero contractors"], VM: BY_NAME["max air"], R4: BY_NAME["rano air"], OF: BY_NAME["overland airways"],
};

export function airlineSite(a: { name: string; iata?: string | null }): string | null {
  return BY_NAME[a.name.trim().toLowerCase()] ?? (a.iata ? BY_IATA[a.iata.toUpperCase()] : undefined) ?? null;
}

/** Short, stable name for an airline's site in our click totals, e.g. "flyairpeace.com". */
export function siteKey(a: { name: string; iata?: string | null }): string | null {
  const url = airlineSite(a);
  return url && new URL(url).hostname.replace(/^www\./, "");
}

export interface AirlineLink {
  url: string;
  /** results = opens on this route and date; route = cities filled in, date still to pick; home = home page */
  opens: "results" | "route" | "home";
}
interface Trip { from: string; to: string; date: string; pax: number } // date = YYYY-MM-DD

// Hitit Crane booking engine: the same query its own search script builds
// (/ibe/js/hitit-ui/1.0.0/searchapi.js, searchV2). Dates must be DD.MM.YYYY and the
// passenger list is required, otherwise it answers "Something went wrong (NIBE020)".
const crane = (host: string) => ({ from, to, date, pax }: Trip): AirlineLink => {
  const q = new URLSearchParams({ tripType: "ONE_WAY", depPort: from, arrPort: to, departureDate: date.split("-").reverse().join(".") });
  [["ADULT", pax], ["CHILD", 0], ["INFANT", 0]].forEach(([type, n], i) => {
    q.set(`passengerQuantities[${i}][passengerType]`, String(type));
    q.set(`passengerQuantities[${i}][passengerSubType]`, "");
    q.set(`passengerQuantities[${i}][quantity]`, String(n));
  });
  q.set("currency", "NGN");
  q.set("lang", "EN");
  return { url: `https://${host}.crane.aero/ibe/availability?${q}`, opens: "results" };
};
// Aero's own form uses the older, flat version of the Crane query.
const aero = ({ from, to, date, pax }: Trip): AirlineLink => ({
  url: `https://book-flyaero.crane.aero/ibe/availability/?${new URLSearchParams({
    depPort: from, arrPort: to, departureDate: date.split("-").reverse().join("."), returnDate: "",
    adult: String(pax), child: "0", infant: "0", tripType: "ONE_WAY", currency: "NGN", lang: "en",
  })}`,
  opens: "results",
});
// Videcom search form: takes the cities from the link but not the date.
const videcom = (base: string) => ({ from, to }: Trip): AirlineLink => ({
  url: `${base}/CustomerPanels/requirementsBS.aspx?${new URLSearchParams({ orig: from, dest: to })}`,
  opens: "route",
});

// Keyed by the airline's home page above. All formats tested Dec 2026; airlines without
// one (Green Africa, Overland) get their home page.
const SEARCH_LINKS: Record<string, (t: Trip) => AirlineLink> = {
  [BY_NAME["air peace"]]: crane("book-airpeace"),
  [BY_NAME["arik air"]]: crane("arikair"),
  [BY_NAME["ibom air"]]: crane("book-ibomair"),
  [BY_NAME["aero contractors"]]: aero,
  [BY_NAME["enugu air"]]: videcom("https://booking.enuguairlines.ng/VARS/Public"),
  [BY_NAME["united nigeria"]]: videcom("https://booking.flyunitednigeria.com/VARS/Public"),
  [BY_NAME["max air"]]: videcom("https://customer2.videcom.com/MaxAir/VARS/Public"),
  [BY_NAME["rano air"]]: videcom("https://customer3.videcom.com/RanoAir/VARS/Public"),
  [BY_NAME.valuejet]: ({ from, to }) => ({
    url: `https://www.flyvaluejet.com/booking?${new URLSearchParams({ departure: from, destination: to })}`,
    opens: "route",
  }),
};

/** Best link for booking a flight: as close to the airline's own search results as it allows. */
export function airlineLink(a: { name: string; iata?: string | null }, trip: Trip): AirlineLink | null {
  const home = airlineSite(a);
  return home ? (SEARCH_LINKS[home]?.(trip) ?? { url: home, opens: "home" }) : null;
}
