"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Schedule the next read only once the previous one settles. A manual refresh
// after an edit always wins over an older response, including across navigation.
export function useLiveRead<T>(url: string, failure: string, interval = 20000) {
  const [result, setResult] = useState<{ url: string; value: T } | null>(null);
  const [problem, setProblem] = useState<{ url: string; message: string } | null>(null);
  const pending = useRef<AbortController | null>(null);
  const reload = useCallback(async () => {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    const timeout = setTimeout(() => request.abort("timeout"), 15000);
    try {
      const response = await fetch(url, { signal: request.signal, cache: "no-store" });
      if (!response.ok) {
        const message = (await response.json().catch(() => null))?.error;
        if (response.status === 404 && pending.current === request) setResult(null);
        throw Error(message || failure);
      }
      const value = (await response.json()) as T;
      if (pending.current === request) {
        setResult({ url, value });
        setProblem(null);
      }
    } catch (error) {
      if (pending.current === request)
        setProblem({
          url,
          message: error instanceof Error && error.name === "Error" ? error.message : failure,
        });
    } finally {
      clearTimeout(timeout);
      if (pending.current === request) pending.current = null;
    }
  }, [url, failure]);
  useEffect(() => {
    let alive = true,
      timer: ReturnType<typeof setTimeout>;
    async function tick() {
      clearTimeout(timer);
      if (!document.hidden && !pending.current) await reload();
      if (alive) {
        clearTimeout(timer);
        timer = setTimeout(tick, interval);
      }
    }
    void tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
      pending.current?.abort();
      pending.current = null;
    };
  }, [reload, interval]);
  const data = result?.url === url ? result.value : null;
  const error = problem?.url === url ? problem.message : null;
  return { data, error, loading: !data && !error, reload };
}
