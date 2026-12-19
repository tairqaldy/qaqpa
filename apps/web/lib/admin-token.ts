// F-DASH-1: the creator signs in with ADMIN_TOKEN. We keep it for this browser tab only
// (sessionStorage), never in a URL or a cookie, and never log it.

const KEY = "qaqpa.adminToken";
const EVENT = "qaqpa:admin-token";

export function getAdminToken(): string | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setAdminToken(token: string | null) {
  try {
    if (token) window.sessionStorage.setItem(KEY, token);
    else window.sessionStorage.removeItem(KEY);
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

/** For useSyncExternalStore. */
export function subscribeAdminToken(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}
