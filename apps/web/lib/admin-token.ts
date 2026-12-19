// F-DASH-1: the creator signs in with ADMIN_TOKEN. We keep it for this browser tab only
// (sessionStorage), never in a URL or a cookie, and never log it.

import { PRINT_KEY } from "./esep";

const KEY = "qaqpa.adminToken";
const REFUSED_KEY = "qaqpa.adminRefused";
const EVENT = "qaqpa:admin-token";

export function getAdminToken(): string | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/**
 * Signing out (null) also drops everything the dashboard left in this tab: the last Esep payload and
 * report that the print page reads (W24).
 */
export function setAdminToken(token: string | null) {
  try {
    if (token) {
      window.sessionStorage.setItem(KEY, token);
      window.sessionStorage.removeItem(REFUSED_KEY);
    } else {
      window.sessionStorage.removeItem(KEY);
      window.sessionStorage.removeItem(PRINT_KEY);
    }
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

/** lib/api.ts calls this when the server answers 401 to an admin call, so sign-in can say why. */
export function noteAdminRefused() {
  try {
    if (window.sessionStorage.getItem(KEY)) window.sessionStorage.setItem(REFUSED_KEY, "1");
  } catch {}
}

/** True after the server refused the stored token (does not clear it; see clearAdminRefused). */
export function peekAdminRefused(): boolean {
  try {
    return window.sessionStorage.getItem(REFUSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function clearAdminRefused() {
  try {
    window.sessionStorage.removeItem(REFUSED_KEY);
  } catch {}
}

/** True once after the server refused the stored token; reading clears it. */
export function takeAdminRefused(): boolean {
  try {
    const v = window.sessionStorage.getItem(REFUSED_KEY) === "1";
    window.sessionStorage.removeItem(REFUSED_KEY);
    return v;
  } catch {
    return false;
  }
}

/** For useSyncExternalStore. */
export function subscribeAdminToken(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}
