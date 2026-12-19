"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Network, PublicHealthDTO } from "@/lib/dto";

/**
 * Which Zcash network this instance runs on. Every coin amount takes its unit from here: "TAZ" on testnet,
 * "ZEC" on mainnet. The root layout reads the public GET /api/health on the server (network-server.ts) and
 * passes it as `initial`, so the first HTML is already right on either network and the demo banner never
 * pops in. Only if the server couldn't reach the API in time does the browser ask /api/health itself
 * (kept 10 minutes in this tab); until then it assumes testnet.
 */
export interface NetworkInfo {
  network: Network;
  testnet: boolean;
  demo: boolean;
  /** "TAZ" on testnet, "ZEC" on mainnet. */
  unit: "TAZ" | "ZEC";
  /** False until /api/health answered (or failed). */
  ready: boolean;
  health: PublicHealthDTO | null;
}

const DEFAULT: NetworkInfo = { network: "testnet", testnet: true, demo: false, unit: "TAZ", ready: false, health: null };
const Ctx = createContext<NetworkInfo>(DEFAULT);

const CACHE_KEY = "qaqpa.health";
const CACHE_MS = 10 * 60_000;
let inflight: Promise<PublicHealthDTO> | null = null;

function fromHealth(h: PublicHealthDTO): NetworkInfo {
  const testnet = h.network !== "mainnet";
  return { network: h.network, testnet, demo: Boolean(h.demo), unit: testnet ? "TAZ" : "ZEC", ready: true, health: h };
}

function readCache(): PublicHealthDTO | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const { at, h } = JSON.parse(raw) as { at: number; h: PublicHealthDTO };
    return Date.now() - at < CACHE_MS ? h : null;
  } catch {
    return null;
  }
}

export function NetworkProvider({ initial = null, children }: { initial?: PublicHealthDTO | null; children: React.ReactNode }) {
  const [info, setInfo] = useState<NetworkInfo>(() => (initial ? fromHealth(initial) : DEFAULT));
  useEffect(() => {
    if (initial) {
      try {
        sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), h: initial }));
      } catch {}
      return;
    }
    let alive = true;
    const cached = readCache();
    if (cached) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from sessionStorage
      setInfo(fromHealth(cached));
      return;
    }
    inflight ??= api.getHealth();
    inflight
      .then((h) => {
        try {
          sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), h }));
        } catch {}
        if (alive) setInfo(fromHealth(h));
      })
      .catch(() => {
        inflight = null;
        if (alive) setInfo((i) => ({ ...i, ready: true }));
      });
    return () => {
      alive = false;
    };
  }, [initial]);
  return <Ctx.Provider value={info}>{children}</Ctx.Provider>;
}

export function useNetwork(): NetworkInfo {
  return useContext(Ctx);
}

/** The coin unit for amounts: "TAZ" on testnet, "ZEC" on mainnet. */
export function useCoinUnit(): "TAZ" | "ZEC" {
  return useContext(Ctx).unit;
}
