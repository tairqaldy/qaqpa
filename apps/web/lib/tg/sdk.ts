// Loading Telegram's WebApp script (.loop/web/miniapp-spec.md §2.1).
// app/tg/page.tsx renders it as a plain parser-blocking <script> (the docs ask for it before other scripts);
// loadTelegramSdk() only injects it when that tag is missing or failed. The launch data Telegram puts in the
// URL fragment is copied to sessionStorage at module load, so a fragment lost later still leaves initData
// readable. initData is a credential: it is never written to localStorage, a URL, a log line or a body.

import type { TgWebApp } from "./bridge";

/** As shown on core.telegram.org/bots/webapps on 20 Dec 2026 (the suffix only busts caches). */
export const TG_SDK_URL = "https://telegram.org/js/telegram-web-app.js?65";

const LAUNCH_KEY = "qaqpa:tg:launch";

declare global {
  interface Window {
    Telegram?: { WebApp?: TgWebApp };
  }
}

function saveLaunchHash() {
  if (typeof window === "undefined") return;
  try {
    const hash = window.location.hash;
    if (hash.includes("tgWebAppData")) window.sessionStorage.setItem(LAUNCH_KEY, hash);
  } catch {
    /* storage blocked: the SDK still has the data */
  }
}
saveLaunchHash();

/** `tgWebAppData` from a fragment like "#tgWebAppData=…&tgWebAppVersion=8.0", decoded once; "" if absent. */
export function initDataFromHash(hash: string | null | undefined): string {
  if (!hash) return "";
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  return params.get("tgWebAppData") ?? "";
}

/** The raw initData: the SDK's, else the fragment saved at launch. "" outside Telegram. */
export function readInitData(app: TgWebApp | null | undefined): string {
  const fromSdk = typeof app?.initData === "string" ? app.initData : "";
  if (fromSdk) return fromSdk;
  if (typeof window === "undefined") return "";
  try {
    return initDataFromHash(window.sessionStorage.getItem(LAUNCH_KEY)) || initDataFromHash(window.location.hash);
  } catch {
    return initDataFromHash(window.location.hash);
  }
}

/** Resolves Telegram.WebApp; injects the script if it is missing. Rejects after `timeoutMs`. */
export function loadTelegramSdk(timeoutMs = 5000): Promise<TgWebApp> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined") return reject(new Error("no window"));
    const found = () => window.Telegram?.WebApp ?? null;
    const now = found();
    if (now) return resolve(now);

    let done = false;
    const finish = (app: TgWebApp | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearInterval(poll);
      if (app) resolve(app);
      else reject(new Error("Telegram SDK did not load"));
    };
    const timer = setTimeout(() => finish(found()), timeoutMs);
    // The tag from page.tsx may still be loading: poll briefly before injecting a second copy.
    const poll = setInterval(() => {
      const app = found();
      if (app) finish(app);
    }, 50);

    const existing = document.querySelector<HTMLScriptElement>('script[src^="https://telegram.org/js/telegram-web-app.js"]');
    if (!existing) {
      const s = document.createElement("script");
      s.src = TG_SDK_URL;
      s.async = true;
      s.onload = () => finish(found());
      s.onerror = () => finish(null);
      document.head.appendChild(s);
    } else {
      existing.addEventListener("load", () => finish(found()), { once: true });
      existing.addEventListener("error", () => finish(found()), { once: true });
    }
  });
}
