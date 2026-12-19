// Clock words for the flow screens (.loop/web/flow-spec.md §1.2), in Asia/Almaty (UTC+5), EN/RU/KK.
//   date + time         20 Dec, 21:00      20 дек., 21:00      20 жел., 21:00
//   date (other year)   18 Jan 2027        18 янв. 2027        18 қаң. 2027
//   relative future     in 1 d 23 h        через 1 д 23 ч      1 к 23 сағ кейін
//   relative past       3 min ago          3 мин назад         3 мин бұрын
//   timer               29:41
// Never dd.mm.yyyy. A number and its unit are joined by a no-break space so "14 min" never splits.
// Pure: every function takes `now` (ms) where the answer depends on it. The words live in lib/i18n/flow/states.ts.

import { makeT, type Lang } from "@/lib/i18n/core";
import { states } from "@/lib/i18n/flow/states";

export const TZ = "Asia/Almaty";
const NBSP = "\u00A0";

type At = string | number | Date;

const toMs = (at: At): number => (typeof at === "number" ? at : at instanceof Date ? at.getTime() : Date.parse(at));

let partsFmt: Intl.DateTimeFormat | null = null;
/** The wall clock in Almaty: year, month (1–12), day, hour, minute. */
export function almatyParts(at: At): { y: number; mo: number; d: number; h: number; mi: number } {
  partsFmt ??= new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const p = partsFmt.formatToParts(new Date(toMs(at)));
  const n = (type: Intl.DateTimeFormatPartTypes) => Number(p.find((x) => x.type === type)?.value ?? 0);
  return { y: n("year"), mo: n("month"), d: n("day"), h: n("hour"), mi: n("minute") };
}

const pad2 = (n: number) => String(n).padStart(2, "0");

function months(lang: Lang): string[] {
  return makeT(states, lang)("clock.months").split(" ");
}

/** "21:00" (24-hour, Almaty). */
export function clockTime(at: At): string {
  const { h, mi } = almatyParts(at);
  return `${pad2(h)}:${pad2(mi)}`;
}

/** "20 Dec" this year, "18 Jan 2027" in another year (the year of `now` in Almaty). */
export function clockDate(at: At, lang: Lang, now: number = Date.now()): string {
  const { y, mo, d } = almatyParts(at);
  const day = `${d}${NBSP}${months(lang)[mo - 1]}`;
  return y === almatyParts(now).y ? day : `${day}${NBSP}${y}`;
}

/** "20 Dec, 21:00"; in another year "18 Jan 2027, 21:00". */
export function clockDateTime(at: At, lang: Lang, now: number = Date.now()): string {
  return `${clockDate(at, lang, now)}, ${clockTime(at)}`;
}

/**
 * A length without direction: "1 d 23 h", "3 h 20 min", "14 min", "40 s" (whole units, rounded down;
 * the smaller unit is left out when it is 0).
 */
export function clockSpan(seconds: number, lang: Lang): string {
  const t = makeT(states, lang);
  const u = (key: "clock.d" | "clock.h" | "clock.min" | "clock.s", n: number) => t(key, { n }).replace(/ /g, NBSP);
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return u("clock.s", s);
  if (s < 3600) return u("clock.min", Math.floor(s / 60));
  if (s < 86_400) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return m ? `${u("clock.h", h)} ${u("clock.min", m)}` : u("clock.h", h);
  }
  const d = Math.floor(s / 86_400);
  const h = Math.floor((s % 86_400) / 3600);
  return h ? `${u("clock.d", d)} ${u("clock.h", h)}` : u("clock.d", d);
}

/** Under this a past moment reads "just now". */
const JUST_NOW_S = 10;

/** "in 14 min" / "3 min ago" (RU "через 14 мин" / "3 мин назад", KK "14 мин кейін" / "3 мин бұрын"). */
export function clockRelative(to: At, lang: Lang, now: number = Date.now()): string {
  const t = makeT(states, lang);
  const diff = (toMs(to) - now) / 1000;
  if (diff >= 1) return t("clock.in", { t: clockSpan(diff, lang) });
  if (diff > -1) return t("clock.now");
  if (-diff < JUST_NOW_S) return t("clock.justNow");
  return t("clock.ago", { t: clockSpan(-diff, lang) });
}

/** 1781 → "29:41"; an hour or more → "1:02:03". Never negative. */
export function clockTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = `${pad2(s % 60)}`;
  return h ? `${h}:${pad2(m)}:${rest}` : `${pad2(m)}:${rest}`;
}

/** How often a relative clock re-renders (§1.2): every second under 2 minutes away, else every minute. */
export function clockTickMs(to: At, now: number = Date.now()): number {
  return Math.abs(toMs(to) - now) < 120_000 ? 1000 : 60_000;
}
