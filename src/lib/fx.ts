// USD -> NGN rate for suppliers that cannot quote in naira (e.g. SerpApi/Google Flights).
// Source: open.er-api.com (free, no key, updated daily), cached in memory for 6h.
// Fallback: NGN_PER_USD env var, then a conservative default.

const TTL_MS = 6 * 3600_000;
const FALLBACK = Number(process.env.NGN_PER_USD || 1360);
let cached: { rate: number; at: number } | null = null;

export async function ngnPerUsd(): Promise<number> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.rate;
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      signal: AbortSignal.timeout(4000),
    });
    const data = await res.json();
    const rate = Number(data?.rates?.NGN);
    if (data?.result === "success" && rate > 100) {
      cached = { rate, at: Date.now() };
      return rate;
    }
  } catch (e) {
    console.warn("[fx] rate fetch failed, using fallback", e instanceof Error ? e.message : e);
  }
  return cached?.rate ?? FALLBACK;
}

/** Round naira prices to the nearest ₦100, like airline fares. */
export const usdToNgn = (usd: number, rate: number) => Math.round((usd * rate) / 100) * 100;
