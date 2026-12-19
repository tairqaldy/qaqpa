"use client"; // Error boundaries must be Client Components

import { useEffect, useSyncExternalStore } from "react";
import { LANG_COOKIE, LOCALE, makeT, pickLang, type Lang } from "@/lib/i18n/core";
import { errors } from "@/lib/i18n/errors";

/**
 * Replaces the root layout when the layout itself fails, so it carries its own <html>, <body> and styles:
 * no providers, no globals.css, no fonts (Next docs: file-conventions/error.md, "Global Error").
 * Language: the qaqpa-lang cookie, then the browser's languages. Theme: next-themes' stored choice, dark by default.
 */

const noop = () => () => {};

function readLang(): Lang {
  const cookie = document.cookie.split("; ").find((c) => c.startsWith(`${LANG_COOKIE}=`))?.split("=")[1];
  return pickLang({ cookie, accept: navigator.languages?.join(",") || navigator.language });
}
function readLight(): boolean {
  try {
    return localStorage.getItem("theme") === "light";
  } catch {
    return false;
  }
}

const DARK = { bg: "#0a0a0a", text: "#f5f5f4", text2: "#b4aea9", text3: "#8f8882", stroke: "rgba(255,255,255,0.14)", btnBg: "#f5f5f4", btnText: "#0a0a0a" };
const LIGHT = { bg: "#fafaf9", text: "#0c0a09", text2: "#57534e", text3: "#78716c", stroke: "rgba(0,0,0,0.12)", btnBg: "#0c0a09", btnText: "#fafaf9" };

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const lang = useSyncExternalStore(noop, readLang, () => "en" as Lang);
  const light = useSyncExternalStore(noop, readLight, () => false);
  const t = makeT(errors, lang);
  const c = light ? LIGHT : DARK;
  const digest = error && typeof error === "object" && "digest" in error && typeof error.digest === "string" ? error.digest : null;

  useEffect(() => {
    console.error(error);
  }, [error]);

  const button: React.CSSProperties = {
    fontFamily: "inherit",
    fontSize: 15,
    fontWeight: 500,
    height: 44,
    padding: "0 18px",
    borderRadius: 12,
    cursor: "pointer",
  };

  return (
    <html lang={LOCALE[lang].slice(0, 2)} style={{ colorScheme: light ? "light" : "dark" }}>
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          background: c.bg,
          color: c.text,
          fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
          fontSize: 15,
          lineHeight: 1.55,
          WebkitFontSmoothing: "antialiased",
        }}
      >
        <title>{t("docTitle")}</title>
        <main style={{ width: "100%", maxWidth: 560, padding: "64px 16px", boxSizing: "border-box", display: "grid", gap: 28 }}>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- the root layout failed: only a full page load helps */}
          <a href="/" style={{ display: "inline-flex", alignItems: "center", gap: 10, color: c.text, textDecoration: "none", fontWeight: 600, fontSize: 17, letterSpacing: "-0.01em" }}>
            <span aria-hidden style={{ width: 22, height: 22, borderRadius: "50%", border: `2px solid ${c.text}`, boxSizing: "border-box" }} />
            Qaqpa
          </a>
          <div style={{ display: "grid", gap: 14 }}>
            <h1 style={{ margin: 0, fontSize: 30, lineHeight: 1.15, fontWeight: 600, letterSpacing: "-0.025em", textWrap: "balance" }}>{t("title")}</h1>
            <p style={{ margin: 0, fontSize: 17, color: c.text2, textWrap: "pretty" }}>{t("body")}</p>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button type="button" onClick={() => retry()} style={{ ...button, border: "none", background: c.btnBg, color: c.btnText }}>
              {t("retry")}
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full page load: the root layout failed */}
            <a href="/" style={{ ...button, display: "inline-flex", alignItems: "center", border: `1px solid ${c.stroke}`, color: c.text, textDecoration: "none", boxSizing: "border-box" }}>
              {t("home")}
            </a>
          </div>
          {digest && (
            <p style={{ margin: 0, paddingTop: 20, borderTop: `1px solid ${c.stroke}`, fontSize: 13, color: c.text3 }}>
              {t("errorId")}: <code style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", color: c.text2, wordBreak: "break-all" }}>{digest}</code>
              <br />
              {t("report")}
            </p>
          )}
        </main>
      </body>
    </html>
  );
}
