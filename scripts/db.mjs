// Neon connection for the maintenance scripts, hardened for slow or flaky networks.
// Each HTTP attempt (including reading the body) has a time limit; timeouts, network errors
// and temporary server errors are retried. SQL and auth errors (4xx) are never retried.
//
// A timed-out write may still have reached the database, so every write sent through this
// connection must be safe to repeat: inserts use pre-generated ids + "on conflict (id) do nothing".
import { neon, neonConfig } from '../node_modules/@neondatabase/serverless/index.mjs';

const RETRY_STATUS = new Set([408, 429, 500, 502, 503, 504]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reason = (e) => (e?.name === 'TimeoutError' ? 'timed out' : e?.cause?.code ?? e?.cause?.message ?? e?.message ?? String(e));

export function retryingFetch({ timeoutMs = 60000, delays = [2000, 5000, 15000], fetchImpl = (...a) => fetch(...a), log = console.error, label = 'database' } = {}) {
  return async (url, init) => {
    for (let attempt = 0; ; attempt++) {
      let problem;
      try {
        const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
        const body = await res.arrayBuffer(); // inside the try: a stalled body is retried too
        if (!RETRY_STATUS.has(res.status) || attempt >= delays.length) {
          return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
        }
        problem = `HTTP ${res.status}`;
      } catch (e) {
        problem = reason(e);
        if (attempt >= delays.length) throw new Error(`${label} unreachable after ${attempt + 1} attempts (last: ${problem})`, { cause: e });
      }
      log(`[${label}] attempt ${attempt + 1} failed (${problem}); retrying in ${delays[attempt] / 1000}s`);
      await sleep(delays[attempt]);
    }
  };
}

export function connect(url) {
  neonConfig.fetchFunction = retryingFetch();
  return neon(url);
}
