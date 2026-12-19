"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "./api";
import { POLL_MS } from "./config";

/**
 * Loads once, then re-fetches every POLL_MS while `keepPolling(data)` is true (api-contract §4).
 * Skips fetches while the tab is hidden. `replace` lets a mutation (new quote, simulate) push
 * fresh data in; polling restarts by itself if the new status can still change.
 */
export function usePoll<T>(load: () => Promise<T>, keepPolling: (data: T) => boolean) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [beat, setBeat] = useState(0);
  const loadRef = useRef(load);
  const keepRef = useRef(keepPolling);
  useEffect(() => {
    loadRef.current = load;
    keepRef.current = keepPolling;
  });

  const refresh = useCallback(async () => {
    try {
      const d = await loadRef.current();
      setData(d);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("unavailable", "Something went wrong.", 0));
    } finally {
      setBeat((b) => b + 1);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (beat === 0) return; // first load still running
    if (error?.code === "not_found" || error?.code === "unauthorized") return;
    if (data !== null && !error && !keepRef.current(data)) return;
    const t = setTimeout(() => {
      if (typeof document !== "undefined" && document.hidden) setBeat((b) => b + 1);
      else void refresh();
    }, POLL_MS);
    return () => clearTimeout(t);
  }, [beat, data, error, refresh]);

  const replace = useCallback((d: T) => {
    setData(d);
    setError(null);
    setBeat((b) => b + 1);
  }, []);

  return { data, error, loading: beat === 0, refresh, replace };
}
