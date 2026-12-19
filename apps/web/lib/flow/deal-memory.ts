// The Kepil deal page's memory on this device (.loop/web/flow-spec.md §4.1, D14 for the reason).
//
// Telegram's in-app browser often reloads the page after the `zcash:` hand-off to the wallet, so a status held only
// in React state would be lost and the vault moment ("Held by Kepil") skipped. After every successful fetch the page
// writes `localStorage["qaqpa:deal:" + id + ":" + role] = { last: status }`; on mount it reads that back as `prev`
// for deriveDeal() (lib/flow/deal-view.ts).
//
// The page's fetch step, as on the pass page:
//
//   const before = readDealMemory(deal.id, deal.role);   // the status of the previous fetch (or the stored one)
//   writeDealMemory(deal);
//   const view = deriveDeal(deal, before ?? inPagePrev, now);
//
// Stored: the last status only. No token, address, amount, note or Telegram data. Each side of a deal has its own
// key, because each side has its own link and its own view.
//
// Every function is safe on the server and where storage throws (private mode, blocked storage, a full quota):
// reads give null, writes do nothing. Each takes an optional storage for tests; the default is window.localStorage.
// With no storage the page keeps its own in-memory `prev`, so a change watched live still plays.

import type { DealDTO, DealRole, DealStatus } from "@/lib/dto";
import type { MemoryStorage } from "./pass-memory";

export type { MemoryStorage } from "./pass-memory";

export interface DealMemory {
  /** The status of the last fetch this device saw for this side of the deal. */
  last: DealStatus;
}

/** "qaqpa:deal:" + id + ":" + role. lib/flow/preview.ts (?stored) writes the same key. */
export const dealMemoryKey = (id: number, role: DealRole): string => `qaqpa:deal:${id}:${role}`;

// A record, so a status added to lib/dto.ts fails the type check here.
const DEAL_STATUSES: Record<DealStatus, true> = {
  offered: true,
  cancelled: true,
  awaiting_payment: true,
  expired: true,
  funded: true,
  awaiting_transfer: true,
  in_progress: true,
  delivered: true,
  verified: true,
  disputed: true,
  releasing: true,
  released: true,
  refunding: true,
  refunded: true,
};

export const isDealStatus = (v: unknown): v is DealStatus =>
  typeof v === "string" && Object.prototype.hasOwnProperty.call(DEAL_STATUSES, v);

/** window.localStorage, or null on the server and where reading it throws (Safari with storage blocked). */
function browserStorage(): MemoryStorage | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

/** The stored JSON back as a DealMemory, or null when it is absent or not one (no known `last`). */
export function parseDealMemory(raw: string | null | undefined): DealMemory | null {
  if (!raw) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object") return null;
  const last = (v as Record<string, unknown>).last;
  return isDealStatus(last) ? { last } : null;
}

/** null when absent, unparsable, on the server, or when localStorage throws (private mode). */
export function readDealMemory(id: number, role: DealRole, storage: MemoryStorage | null = browserStorage()): DealMemory | null {
  if (!storage) return null;
  try {
    return parseDealMemory(storage.getItem(dealMemoryKey(id, role)));
  } catch {
    return null;
  }
}

/** After every successful fetch: last = deal.status, under this side's key. */
export function writeDealMemory(
  deal: Pick<DealDTO, "id" | "role" | "status">,
  storage: MemoryStorage | null = browserStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(dealMemoryKey(deal.id, deal.role), JSON.stringify({ last: deal.status }));
  } catch {
    // Quota or blocked storage: the page still works, it just can't replay the vault after a reload.
  }
}

/** Removes this side's entry (nothing personal is in it; for tests and a future "forget" action). */
export function forgetDealMemory(id: number, role: DealRole, storage: MemoryStorage | null = browserStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(dealMemoryKey(id, role));
  } catch {
    // Nothing to do: the entry holds no personal data.
  }
}
