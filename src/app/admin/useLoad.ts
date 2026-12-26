import { useEffect, useState } from "react";

export const FAILED = "We couldn't load this. Reload the page to try again.";

/** Fetch JSON for a URL; loading is simply "the answer isn't for this URL yet". */
export function useLoad<T>(url: string) {
  const [got, setGot] = useState<{ url: string; data: T | null } | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const stop = new AbortController();
    fetch(url, { signal: stop.signal })
      .then(async (r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((data) => setGot({ url, data }), () => { if (!stop.signal.aborted) setGot({ url, data: null }); });
    return () => stop.abort();
  }, [url, turn]);
  const loading = got?.url !== url;
  return { data: loading ? null : got.data, loading, reload: () => setTurn((t) => t + 1) };
}
