// The creator's "Set up your channel" checklist (.loop/final/contract.md D11) and the mock plan override of the
// website tour (D12). Pure except for the small link-shared store. Everything is derived from what the Mini App
// already receives (TgCreatorDTO), so it works for a real creator too.

import type { TgCreatorDTO } from "./types";

export type SetupStepId = "connected" | "price" | "link" | "member";

export interface SetupStep {
  id: SetupStepId;
  done: boolean;
}

export interface SetupProgress {
  steps: SetupStep[];
  done: number;
  total: number;
  /** The first step that is not done yet (null when the channel is fully set up). */
  next: SetupStepId | null;
  complete: boolean;
}

/**
 * connected: the creator data exists. price: at least one plan. link: the creator copied or shared the link (stored on
 * this device), or somebody already joined, which proves it was shared. member: someone is in.
 */
export function setupProgress(view: TgCreatorDTO | null, linkShared: boolean): SetupProgress {
  const members = view ? view.activeMembers + view.plans.reduce((n, p) => n + p.members, 0) : 0;
  const hasMember = members > 0 || (view?.newMembers ?? 0) > 0;
  const flags: Record<SetupStepId, boolean> = {
    connected: view !== null,
    price: (view?.plans.length ?? 0) > 0,
    link: linkShared || hasMember,
    member: hasMember,
  };
  const order: SetupStepId[] = ["connected", "price", "link", "member"];
  const steps = order.map((id) => ({ id, done: flags[id] }));
  const next = steps.find((s) => !s.done)?.id ?? null;
  const done = steps.filter((s) => s.done).length;
  return { steps, done, total: steps.length, next, complete: next === null };
}

// ---------- "link shared" (per channel, on this device)

const SHARED_PREFIX = "qaqpa:tg:shared:";
const memory = new Set<string>();
const listeners = new Set<() => void>();

export const sharedKey = (view: TgCreatorDTO | null) => `${SHARED_PREFIX}${view?.plans[0]?.slug ?? "channel"}`;

/** `persist` is false in mock mode, so a sample never leaves a flag behind that changes the next visit. */
export function readLinkShared(key: string, persist = true): boolean {
  if (memory.has(key)) return true;
  if (!persist) return false;
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function markLinkShared(key: string, persist = true): void {
  memory.add(key);
  if (persist) {
    try {
      localStorage.setItem(key, "1");
    } catch {
      /* private mode: remembered until the page closes */
    }
  }
  listeners.forEach((l) => l());
}

export function subscribeShared(l: () => void): () => void {
  listeners.add(l);
  return () => void listeners.delete(l);
}

// ---------- one-shot hints between screens (the intro → home scroll, the checklist → creator link focus)

const hints = new Set<"checklist" | "link">();
export const requestHint = (h: "checklist" | "link") => void hints.add(h);
export function takeHint(h: "checklist" | "link"): boolean {
  return hints.delete(h);
}

// ---------- the mock plan override (?price=&period=, mock mode only)

export interface MockPlanOverride {
  priceKzt?: number;
  period?: "monthly" | "lifetime";
  /** `paid=1`: one subscriber has just paid (the /creators tour's "Play a payment"). */
  paid?: boolean;
}

/** `price` in whole tenge (100 to 1 000 000, the bot's own limits) and `period` monthly|lifetime; anything else is ignored. */
export function parseMockPlan(price: string | null | undefined, period: string | null | undefined, paid?: string | null): MockPlanOverride | null {
  const out: MockPlanOverride = {};
  if (price && /^\d{1,7}$/.test(price.trim())) {
    const n = Number(price.trim());
    if (n >= 100 && n <= 1_000_000) out.priceKzt = n;
  }
  if (period === "monthly" || period === "lifetime") out.period = period;
  if (paid === "1") out.paid = true;
  return out.priceKzt !== undefined || out.period !== undefined || out.paid ? out : null;
}

let planOverride: MockPlanOverride | null = null;
export const setMockPlanOverride = (o: MockPlanOverride | null) => void (planOverride = o);
export const getMockPlanOverride = () => planOverride;
