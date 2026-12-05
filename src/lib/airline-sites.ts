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
