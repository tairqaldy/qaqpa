// The Mini App's screen stack (.loop/web/miniapp-spec.md §1.1). One route, /tg; screens are pushed and popped
// in client state, so Telegram's launch data in the URL fragment stays intact and BackButton is trivial.
// Sheets sit above the stack: Back closes an open sheet first, then pops. Pure: no React, no DOM.

export type TgScreen =
  | { kind: "intro" }
  | { kind: "home" }
  | { kind: "pass"; number: number }
  | { kind: "deal"; id: number }
  | { kind: "creator" }
  /** "Get started": the three /start steps (wallet, test coins, a practice payment) inside the Mini App. */
  | { kind: "start" };

export type TgSheet =
  | { kind: "settings" }
  | { kind: "problem"; dealId: number }
  | { kind: "delivered"; dealId: number }
  | { kind: "decline"; dealId: number }
  /** "Release the money?": the confirm step of "Received" where Telegram has no native confirm (before 6.2, frames). */
  | { kind: "received"; dealId: number };

export interface NavState {
  stack: TgScreen[];
  sheet: TgSheet | null;
  /** 1 after a push, -1 after a pop: the direction of the screen motion. */
  dir: 1 | -1;
}

export type NavAction =
  | { type: "push"; screen: TgScreen }
  | { type: "pop" }
  /** Swap the top screen (intro → home, so Back never returns to the intro). */
  | { type: "replace"; screen: TgScreen }
  | { type: "reset"; stack: TgScreen[] }
  | { type: "openSheet"; sheet: TgSheet }
  | { type: "closeSheet" }
  /** BackButton: close the sheet if one is open, else pop. */
  | { type: "back" };

const HOME: TgScreen = { kind: "home" };

/** The fixed clock of the mock (D9): every sample date is relative to it. */
export const MOCK_NOW = Date.parse("2026-12-20T09:00:00Z");

/** Set on this device once the intro's "Continue" was pressed (not in preview frames). */
export const INTRO_KEY = "qaqpa:tg:intro";

export function screenKey(s: TgScreen): string {
  switch (s.kind) {
    case "pass":
      return `pass-${s.number}`;
    case "deal":
      return `deal-${s.id}`;
    default:
      return s.kind;
  }
}

export function sameScreen(a: TgScreen, b: TgScreen): boolean {
  return screenKey(a) === screenKey(b);
}

export function topScreen(nav: NavState): TgScreen {
  return nav.stack[nav.stack.length - 1] ?? HOME;
}

export function canGoBack(nav: NavState): boolean {
  return nav.sheet !== null || nav.stack.length > 1;
}

export function navReducer(state: NavState, action: NavAction): NavState {
  switch (action.type) {
    case "push": {
      if (sameScreen(topScreen(state), action.screen)) return state.sheet ? { ...state, sheet: null } : state;
      return { stack: [...state.stack, action.screen], sheet: null, dir: 1 };
    }
    case "pop":
      if (state.stack.length <= 1) return state;
      return { stack: state.stack.slice(0, -1), sheet: null, dir: -1 };
    case "replace":
      return { stack: [...state.stack.slice(0, -1), action.screen], sheet: null, dir: 1 };
    case "reset":
      return { stack: action.stack.length ? action.stack : [HOME], sheet: null, dir: -1 };
    case "openSheet":
      return { ...state, sheet: action.sheet };
    case "closeSheet":
      return state.sheet ? { ...state, sheet: null } : state;
    case "back":
      if (state.sheet) return { ...state, sheet: null };
      return navReducer(state, { type: "pop" });
  }
}

const START = /^(p_\d{1,12}|d_\d{1,12}|creator|start)$/;

/**
 * Telegram's signed start_param (or ?open=): "p_1042" → pass 1042, "d_7" → Kepil #7, "creator" → the creator
 * screen, "start" → Get started. Anything else → null.
 */
export function parseStartParam(value: string | null | undefined): TgScreen | null {
  if (!value || !START.test(value)) return null;
  if (value === "creator") return { kind: "creator" };
  if (value === "start") return { kind: "start" };
  const n = Number(value.slice(2));
  if (!Number.isSafeInteger(n) || n <= 0) return null;
  return value.startsWith("p_") ? { kind: "pass", number: n } : { kind: "deal", id: n };
}

/**
 * The first screen (§1.1): the start_param, else ?open=, both as [home, target]; else home, with the intro
 * before it on the first run on this device.
 */
export function initialNav(o: { startParam?: string | null; open?: string | null; introSeen: boolean }): NavState {
  const target = parseStartParam(o.startParam) ?? parseStartParam(o.open);
  if (target) return { stack: [HOME, target], sheet: null, dir: 1 };
  return { stack: [o.introSeen ? HOME : { kind: "intro" }], sheet: null, dir: 1 };
}

/** Forced states of the mock (?screen=loading …): the data layer answers this way on every call. */
export type MockForce = "loading" | "error" | "expired" | "outside" | "badSignIn";

export interface MockScreen {
  nav: NavState;
  force: MockForce | null;
}

/**
 * The mock's ?screen= (§5.2): intro | home | creator | settings | loading | error | expired | outside |
 * not-found | pass-<n> | deal-<id> | problem-<id> | delivered-<id> | decline-<id> | received-<id>. Unknown or
 * empty → null
 * (the normal first screen).
 */
export function parseMockScreen(value: string | null | undefined): MockScreen | null {
  if (!value) return null;
  const nav = (stack: TgScreen[], sheet: TgSheet | null = null): NavState => ({ stack, sheet, dir: 1 });
  switch (value) {
    case "intro":
      return { nav: nav([{ kind: "intro" }]), force: null };
    case "home":
      return { nav: nav([HOME]), force: null };
    case "creator":
      return { nav: nav([HOME, { kind: "creator" }]), force: null };
    case "settings":
      return { nav: nav([HOME], { kind: "settings" }), force: null };
    case "loading":
    case "error":
    case "expired":
    case "outside":
      return { nav: nav([HOME]), force: value };
    case "bad-sign-in":
      return { nav: nav([HOME]), force: "badSignIn" };
    case "not-found":
      return { nav: nav([HOME, { kind: "pass", number: 9999 }]), force: null };
  }
  const m = /^(pass|deal|problem|delivered|decline|received)-(\d{1,12})$/.exec(value);
  if (!m) return null;
  const n = Number(m[2]);
  if (m[1] === "pass") return { nav: nav([HOME, { kind: "pass", number: n }]), force: null };
  const deal: TgScreen = { kind: "deal", id: n };
  if (m[1] === "deal") return { nav: nav([HOME, deal]), force: null };
  return { nav: nav([HOME, deal], { kind: m[1] as "problem" | "delivered" | "decline" | "received", dealId: n }), force: null };
}
