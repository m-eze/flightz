// Airports and the map of Nigeria used by the home page.
export interface AirportInfo { city: string; lon: number; lat: number; major?: boolean }

export const AIRPORTS: Record<string, AirportInfo> = {
  LOS: { city: "Lagos", lon: 3.32, lat: 6.58, major: true },
  ABV: { city: "Abuja", lon: 7.26, lat: 9.01, major: true },
  KAN: { city: "Kano", lon: 8.52, lat: 12.05, major: true },
  PHC: { city: "Port Harcourt", lon: 6.95, lat: 5.02, major: true },
  ENU: { city: "Enugu", lon: 7.56, lat: 6.47, major: true },
  QUO: { city: "Uyo", lon: 8.09, lat: 4.87 },
  CBQ: { city: "Calabar", lon: 8.35, lat: 4.98, major: true },
  BNI: { city: "Benin City", lon: 5.6, lat: 6.32 },
  QOW: { city: "Owerri", lon: 7.21, lat: 5.43 },
  ILR: { city: "Ilorin", lon: 4.49, lat: 8.44, major: true },
  IBA: { city: "Ibadan", lon: 3.98, lat: 7.36 },
  JOS: { city: "Jos", lon: 8.87, lat: 9.64, major: true },
  KAD: { city: "Kaduna", lon: 7.32, lat: 10.7 },
  AKR: { city: "Akure", lon: 5.3, lat: 7.25 },
  ABB: { city: "Asaba", lon: 6.66, lat: 6.2 },
  MIU: { city: "Maiduguri", lon: 13.08, lat: 11.86, major: true },
  SKO: { city: "Sokoto", lon: 5.21, lat: 12.92, major: true },
  YOL: { city: "Yola", lon: 12.43, lat: 9.26, major: true },
  QRW: { city: "Warri", lon: 5.82, lat: 5.6 },
  GMO: { city: "Gombe", lon: 10.9, lat: 10.3 },
  BCU: { city: "Bauchi", lon: 9.74, lat: 10.48 },
  DKA: { city: "Katsina", lon: 7.66, lat: 13.01 },
};
export const cityName = (code: string) => AIRPORTS[code]?.city ?? code;
export const AIRPORT_OPTIONS = Object.entries(AIRPORTS)
  .map(([code, a]) => ({ code, city: a.city }))
  .sort((a, b) => a.city.localeCompare(b.city));

// Country outline, simplified. Source: Natural Earth (public domain).
export const BORDER: [number, number][] = [[8.5,4.77],[7.46,4.41],[7.08,4.46],[6.7,4.24],[5.9,4.26],[5.36,4.89],[5.03,5.61],[4.33,6.27],[3.57,6.26],[2.69,6.26],[2.75,7.87],[2.72,8.51],[2.91,9.14],[3.22,9.44],[3.71,10.06],[3.6,10.33],[3.8,10.73],[3.57,11.33],[3.61,11.66],[3.68,12.55],[3.97,12.96],[4.11,13.53],[4.37,13.75],[5.44,13.87],[6.45,13.49],[6.82,13.12],[7.33,13.1],[7.8,13.34],[9.01,12.83],[9.52,12.85],[10.11,13.28],[10.7,13.25],[10.99,13.39],[11.53,13.33],[12.3,13.04],[13.08,13.6],[13.32,13.56],[14,12.46],[14.18,12.48],[14.58,12.09],[14.47,11.9],[14.42,11.57],[13.57,10.8],[13.31,10.16],[13.17,9.64],[12.96,9.42],[12.75,8.72],[12.22,8.31],[12.06,7.8],[11.84,7.4],[11.75,6.98],[11.06,6.64],[10.5,7.06],[10.12,7.04],[9.52,6.45],[9.23,6.44],[8.76,5.48]];
