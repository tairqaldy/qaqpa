"use client";

import { useEffect } from "react";
import { usePoll } from "@/lib/use-poll";
import { setAdminToken } from "@/lib/admin-token";

/** One admin GET with retry on failure; a 401 signs the creator out (F-DASH-1). */
export function useAdmin<T>(load: () => Promise<T>) {
  const q = usePoll(load, () => false);
  useEffect(() => {
    if (q.error?.code === "unauthorized") setAdminToken(null);
  }, [q.error]);
  return q;
}
