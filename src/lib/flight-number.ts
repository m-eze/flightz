/** One spelling for a flight number: "P4 7120", "p47120" and "P407120" are the same flight. */
export const normNumber = (n: string) => { const c = n.replace(/\s+/g, "").toUpperCase(); return c.slice(0, 2) + c.slice(2).replace(/^0+(?=\d)/, ""); };
