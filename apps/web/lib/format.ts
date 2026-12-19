// Display formatting. Money arrives as exact strings (api-contract §1); we only round for display.
// People see "2 000 ₸" (ru-KZ grouping) and ZEC with a decimal dot, "0.00632766 ZEC", the way wallets
// show and expect it (Tair, A0 review, 19 Dec). Times are Asia/Almaty.

const TZ = "Asia/Almaty";

/** "2000.00" → "2 000 ₸" (whole tenge; tiyn are not shown). */
export function formatKzt(kzt: string | number, opts: { tiyn?: boolean } = {}): string {
  const n = typeof kzt === "number" ? kzt : Number(kzt);
  if (!Number.isFinite(n)) return "— ₸";
  const digits = opts.tiyn ? 2 : 0;
  return (
    new Intl.NumberFormat("ru-KZ", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n) +
    " ₸"
  );
}

/**
 * "0.00632766" → "0.00632766", "12345.5" → "12 345.5". Keeps the exact digits of the string instead of going
 * through a float, then trims trailing zeros down to `minDecimals`.
 */
export function formatZec(zec: string, opts: { unit?: boolean; minDecimals?: number } = {}): string {
  const { unit = false, minDecimals = 0 } = opts;
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(zec.trim());
  if (!m) return unit ? "— ZEC" : "—";
  const [, sign = "", int, frac = ""] = m;
  let f = frac.replace(/0+$/, "");
  if (f.length < minDecimals) f = f.padEnd(minDecimals, "0");
  const intGrouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const out = sign + intGrouped + (f ? "." + f : "");
  return unit ? out + " ZEC" : out;
}

/** Zatoshi string → ZEC decimal string ("632766" → "0.00632766"). Exact, bigint-based. */
export function zatToZec(zat: string): string {
  const neg = zat.startsWith("-");
  const digits = (neg ? zat.slice(1) : zat).padStart(9, "0");
  const int = digits.slice(0, -8).replace(/^0+(?=\d)/, "");
  const frac = digits.slice(-8).replace(/0+$/, "");
  return (neg ? "-" : "") + int + (frac ? "." + frac : "");
}

const dtf = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, ...o });

/** "2026-12-19T11:30:00Z" → "19 Dec, 16:30" (Astana / Almaty time). */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return `${dtf({ day: "numeric", month: "short" }).format(d)}, ${formatTime(iso)}`;
}

/** "2026-12-19T11:30:00Z" → "16:30". */
export function formatTime(iso: string): string {
  return dtf({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
}

/** "2027-01-18T11:31:00Z" → "18.01.2027". */
export function formatDate(iso: string): string {
  const parts = dtf({ day: "2-digit", month: "2-digit", year: "numeric" }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")}.${get("month")}.${get("year")}`;
}

/** Seconds left until `iso`, never negative. */
export function secondsUntil(iso: string, now: number = Date.now()): number {
  return Math.max(0, Math.floor((new Date(iso).getTime() - now) / 1000));
}

/** 1799 → "29:59". */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** "utest1abcdef…" shortened for tight spots; the full value is always copyable next to it. */
export function shortAddress(addr: string, head = 10, tail = 6): string {
  return addr.length <= head + tail + 1 ? addr : `${addr.slice(0, head)}…${addr.slice(-tail)}`;
}

/** A length in days for people: 0.0069 → "10 minutes", 1 → "1 day", 365 → "365 days". */
export function durationLabel(days: number): string {
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  if (days <= 0) return "None";
  if (days < 1 / 24) return plural(Math.max(1, Math.round(days * 1440)), "minute");
  if (days < 1) return plural(Math.round(days * 24), "hour");
  return plural(Math.round(days * 100) / 100, "day");
}

/** 1 → "1 month", 3 → "3 months", 12 → "12 months"; lifetime → "Forever". Demo plans can be minutes long. */
export function periodLabel(periods: number, periodDays: number | null): string {
  if (periodDays === null) return "Forever";
  if (periodDays === 30) return periods === 1 ? "1 month" : `${periods} months`;
  return durationLabel(periods * periodDays);
}

/** Period choices the checkout offers: 1, 3, 12 as far as `maxPeriods` allows (F-PASS-7). */
export function periodOptions(maxPeriods: number): number[] {
  return [1, 3, 12].filter((p) => p <= Math.max(1, maxPeriods));
}
