// The pass page's memory on this device (.loop/web/flow-spec.md D14, §3.1, §3.2).
//
// Telegram's in-app browser often reloads the page after the `zcash:` hand-off to the wallet, so a status held
// only in React state would be lost and the You're in moment skipped. After every successful fetch the page writes
// `localStorage["qaqpa:pass:" + number] = { last, exp, gate }`; on mount it reads that back as `prev` for derivePass().
//
// Stored: the last status, the expiry it had and whether the moment for that status has played. No token, address,
// amount or Telegram data. "Delete my data" removes the key (forgetPassMemory).
//
// Every function is safe on the server and where storage throws (private mode, blocked storage, a full quota):
// reads give null, writes do nothing. Each takes an optional storage for tests; the default is window.localStorage.

import type { PassDTO, PassStatus } from "@/lib/dto";

export interface PassMemory {
  /** The status of the last fetch this device saw. */
  last: PassStatus;
  /** `expiresAt` of that fetch (null before the pass opens, and for lifetime). A later date means a renewal landed. */
  exp: string | null;
  /** 1 once the moment for the change out of `last` has played here, so a reload doesn't replay it. */
  gate: 0 | 1;
}

/** The part of Storage this file uses. */
export type MemoryStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** "qaqpa:pass:" + number. lib/flow/preview.ts (?stored) writes the same key. */
export const passMemoryKey = (number: number): string => `qaqpa:pass:${number}`;

// A record, so a status added to lib/dto.ts fails the type check here.
const PASS_STATUSES: Record<PassStatus, true> = { awaiting: true, seen: true, partial: true, active: true, grace: true, expired: true };

const isPassStatus = (v: unknown): v is PassStatus => typeof v === "string" && Object.prototype.hasOwnProperty.call(PASS_STATUSES, v);

/** window.localStorage, or null on the server and where reading it throws (Safari with storage blocked). */
function browserStorage(): MemoryStorage | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * The stored JSON back as a PassMemory, or null when it is absent or not one (no known `last`).
 * A missing or odd `gate` reads 0 and a missing or odd `exp` reads null.
 */
export function parsePassMemory(raw: string | null | undefined): PassMemory | null {
  if (!raw) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!isPassStatus(o.last)) return null;
  return { last: o.last, exp: typeof o.exp === "string" ? o.exp : null, gate: o.gate === 1 ? 1 : 0 };
}

/** What a fetch of this pass writes when nothing was stored before: `{ last: status, exp: expiresAt, gate }`. */
export function memoryOf(pass: Pick<PassDTO, "status" | "expiresAt">, gate: 0 | 1 = 0): PassMemory {
  return { last: pass.status, exp: pass.expiresAt, gate };
}

/** null when absent, unparsable, on the server, or when localStorage throws (private mode). */
export function readPassMemory(number: number, storage: MemoryStorage | null = browserStorage()): PassMemory | null {
  if (!storage) return null;
  try {
    return parsePassMemory(storage.getItem(passMemoryKey(number)));
  } catch {
    return null;
  }
}

function save(number: number, memory: PassMemory, storage: MemoryStorage | null): void {
  if (!storage) return;
  try {
    storage.setItem(passMemoryKey(number), JSON.stringify({ last: memory.last, exp: memory.exp, gate: memory.gate }));
  } catch {
    // Quota or blocked storage: the page still works, it just can't replay a moment after a reload.
  }
}

/**
 * After every successful fetch: last = pass.status, exp = pass.expiresAt, then `patch` on top.
 * The gate is kept while the status stays the same and starts at 0 when the status changes: a new status is a new
 * change to watch (the first activation's gate must not block a later renewal from grace, or a pass that expired,
 * was paid short and then paid in full).
 */
export function writePassMemory(
  pass: Pick<PassDTO, "number" | "status" | "expiresAt">,
  patch: Partial<PassMemory> = {},
  storage: MemoryStorage | null = browserStorage(),
): void {
  if (!storage) return;
  const before = readPassMemory(pass.number, storage);
  const gate: 0 | 1 = before && before.last === pass.status ? before.gate : 0;
  save(pass.number, { ...memoryOf(pass, gate), ...patch }, storage);
}

/** When the You're in or renewal moment ends: gate = 1. Nothing stored, nothing to mark. */
export function markGatePlayed(number: number, storage: MemoryStorage | null = browserStorage()): void {
  const before = readPassMemory(number, storage);
  if (!before || before.gate === 1) return;
  save(number, { ...before, gate: 1 }, storage);
}

/** After "Delete my data" (204): the device forgets the pass too. */
export function forgetPassMemory(number: number, storage: MemoryStorage | null = browserStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(passMemoryKey(number));
  } catch {
    // Nothing to do: the entry holds no personal data.
  }
}
