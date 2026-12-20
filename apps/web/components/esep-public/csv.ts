// Reads a list of received payments in the browser (Esep for hire, /esep). Flexible about the file (a wallet export
// with extra columns, a header in any of our languages, timestamps), strict about the values. Only the date and the
// amount of each row leave the browser, as "YYYY-MM-DD,amount" lines: txids, addresses, memos and names never do.
// The server checks the normalized lines again with the same rules (packages/core/src/reports.ts parseReportCsv).

export type CsvProblem =
  | "empty" | "too_long" | "too_many_rows" | "columns" | "no_columns" | "formula" | "date" | "future_date" | "old_date"
  | "amount" | "negative" | "zero" | "too_large" | "outside_period" | "period" | "period_too_long";

export const MAX_ROWS = 500;
export const MAX_ZEC = 100_000;
/** A file larger than this is refused before it is read (a list of 500 payments is far smaller). */
export const MAX_FILE_BYTES = 512 * 1024;
const ZAT = 100_000_000;
const ZCASH_LAUNCH = "2016-10-28";
/** Payments older than this many days (today included) are refused, as on the server (reports.ts
 * REPORT_MAX_AGE_DAYS): CoinGecko's free API serves daily ZEC prices for the past 365 days only. */
export const MAX_AGE_DAYS = 365;

export interface PaymentRow { line: number; date: string; zat: number }
export interface ParseResult {
  rows: PaymentRow[];
  problems: { line: number; problem: CsvProblem }[];
  /** Columns read (0-based) and whether line 1 was a header; null when nothing could be read. */
  columns: { date: number; amount: number; header: boolean; total: number } | null;
}

/** Today in Asia/Almaty (UTC+5 all year, as the server counts it). */
export function almatyToday(nowMs = Date.now()): string {
  return new Date(nowMs + 5 * 3600_000).toISOString().slice(0, 10);
}

/** The oldest payment day a report values: MAX_AGE_DAYS back from `today` (today included), never before Zcash. */
export function earliestDate(today: string): string {
  const d = new Date(Date.parse(`${today}T00:00:00Z`) - (MAX_AGE_DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
  return d < ZCASH_LAUNCH ? ZCASH_LAUNCH : d;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function validDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

/** A date or a timestamp → its Almaty calendar day. Times with a zone (Z, +05:00) are converted; times without one
 * are taken as Almaty time already; 10-digit Unix seconds are accepted (some wallet exports use them). */
export function readDate(cell: string): string | null {
  const s = cell.trim();
  const dmy = /^(\d{2})\.(\d{2})\.(\d{4})(?:[ T,]+\d{1,2}:\d{2}(?::\d{2})?)?$/.exec(s);
  if (dmy) { const d = `${dmy[3]}-${dmy[2]}-${dmy[1]}`; return validDate(d) ? d : null; }
  if (/^\d{10}$/.test(s)) return almatyToday(Number(s) * 1000);
  const iso = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)\s*(Z|[+-]\d{2}:?\d{2})?)?$/.exec(s);
  if (!iso) return null;
  if (!validDate(iso[1]!)) return null;
  if (!iso[2] || !iso[3]) return iso[1]!;
  const t = Date.parse(`${iso[1]}T${iso[2]}${iso[3].length === 5 ? `${iso[3].slice(0, 3)}:${iso[3].slice(3)}` : iso[3]}`);
  return Number.isNaN(t) ? null : almatyToday(t);
}

/** "0.5" → 50000000; null when it is not a plain positive decimal with at most 8 decimals. */
export function zecToZat(s: string): number | null {
  const m = /^(\d{1,8})(?:\.(\d{1,8}))?$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * ZAT + Number((m[2] ?? "").padEnd(8, "0"));
}

/** 50000000 → "0.5" (exact, no float rounding). */
export function zatToZec(zat: number): string {
  const int = Math.floor(zat / ZAT);
  const frac = String(zat % ZAT).padStart(8, "0").replace(/0+$/, "");
  return frac ? `${int}.${frac}` : String(int);
}

function unquote(cell: string): string {
  const t = cell.replace(/^ +| +$/g, "");
  return (t.length >= 2 && t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1).replace(/""/g, '"') : t).replace(/^ +/, "");
}

function splitLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "", quoted = false;
  for (const ch of line) {
    if (ch === '"') { quoted = !quoted; cur += ch; continue; }
    if (ch === sep && !quoted) { out.push(cur); cur = ""; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}

/** A spreadsheet runs a cell that starts with =, +, @, a tab or CR as a formula; a minus too unless a number follows. */
const isFormula = (c: string) => /^[=+@\t\r]/.test(c) || (/^-/.test(c) && !/^-\d+(?:[.,]\d+)?(?:\s*(?:zec|taz))?$/i.test(c));
/** Amount cell → plain decimal: a unit suffix and spaces dropped, a decimal comma made a dot. */
function cleanAmount(c: string): string {
  let s = c.trim().replace(/\s*(?:zec|taz|зек)$/i, "").replace(/[\s\u00A0\u202F]/g, "");
  if (s.includes(",") && !s.includes(".") && (s.match(/,/g) ?? []).length === 1) s = s.replace(",", ".");
  return s;
}
const looksLikeAmount = (c: string) => /^-?\d{1,8}(?:[.,]\d{1,8})?(?:\s*(?:zec|taz))?$/i.test(c.trim());

const DATE_HEAD = /date|time|day|дата|время|күн|уақыт|timestamp|когда/i;
const AMOUNT_HEAD = /amount|zec|taz|sum|сумм|сома|value|received|получ|кол|мөлшер/i;

/** The separator: a tab, a semicolon or a comma, whichever splits the first line into the most cells. */
function pickSeparator(line: string): string {
  let best = ",", n = 0;
  for (const s of ["\t", ";", ","]) {
    const k = splitLine(line, s).length;
    if (k > n) { best = s; n = k; }
  }
  return best;
}

/**
 * Parses pasted text or a file. Picks the date and amount columns from a header (date/дата/күні, amount/zec/сумма…)
 * or, without one, from the first data row; every other column is ignored and stays in the browser.
 */
export function parsePayments(text: string, today: string): ParseResult {
  const problems: ParseResult["problems"] = [];
  const lines = text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  const first = lines.findIndex((l) => l.trim() !== "");
  if (first < 0) return { rows: [], problems: [{ line: 0, problem: "empty" }], columns: null };
  const sep = pickSeparator(lines[first]!);
  const head = splitLine(lines[first]!, sep).map((c) => unquote(c).trim());
  const header = head.every((c) => readDate(c) === null && !looksLikeAmount(c)) && head.some((c) => /\p{L}/u.test(c));

  let date = -1, amount = -1;
  if (header) {
    date = head.findIndex((c) => DATE_HEAD.test(c));
    amount = head.findIndex((c, i) => i !== date && AMOUNT_HEAD.test(c));
  }
  const dataStart = header ? first + 1 : first;
  if (date < 0 || amount < 0) {
    const sample = lines.slice(dataStart).find((l) => l.trim() !== "");
    const cells = sample ? splitLine(sample, sep).map((c) => unquote(c).trim()) : [];
    if (cells.length === 2) { date = 0; amount = 1; }
    else {
      date = cells.findIndex((c) => readDate(c) !== null);
      amount = cells.findIndex((c, i) => i !== date && looksLikeAmount(c));
    }
  }
  // No column reads as a date or an amount: a problem with the whole file, not with one line's cell count.
  if (date < 0 || amount < 0) return { rows: [], problems: [{ line: 0, problem: "no_columns" }], columns: null };
  const total = header ? head.length : splitLine(lines[dataStart] ?? "", sep).length;

  const rows: PaymentRow[] = [];
  const earliest = earliestDate(today);
  let sum = 0;
  for (let i = dataStart; i < lines.length; i++) {
    const raw = lines[i]!;
    if (raw.trim() === "") continue;
    const line = i + 1;
    if (rows.length >= MAX_ROWS) { problems.push({ line, problem: "too_many_rows" }); break; }
    const cells = splitLine(raw, sep).map(unquote);
    if (cells.length === total + 1 && cells[total]!.trim() === "") cells.pop(); // a trailing separator
    // Another cell count than the first line means a split went wrong (a decimal comma in a comma list: "1,5" would
    // read as 1). Never guess an amount.
    if (cells.length !== total) { problems.push({ line, problem: "columns" }); continue; }
    const d = cells[date]!, a = cells[amount]!;
    if (isFormula(d) || isFormula(a)) { problems.push({ line, problem: "formula" }); continue; }
    const day = readDate(d);
    if (!day) { problems.push({ line, problem: "date" }); continue; }
    if (day > today) { problems.push({ line, problem: "future_date" }); continue; }
    if (day < earliest) { problems.push({ line, problem: "old_date" }); continue; }
    const amt = cleanAmount(a);
    if (amt.startsWith("-")) { problems.push({ line, problem: "negative" }); continue; }
    const zat = zecToZat(amt);
    if (zat === null) { problems.push({ line, problem: "amount" }); continue; }
    if (zat === 0) { problems.push({ line, problem: "zero" }); continue; }
    if (zat > MAX_ZEC * ZAT) { problems.push({ line, problem: "too_large" }); continue; }
    sum += zat;
    rows.push({ line, date: day, zat });
  }
  if (rows.length === 0 && problems.length === 0) problems.push({ line: 0, problem: "empty" });
  if (sum > MAX_ZEC * ZAT) problems.push({ line: 0, problem: "too_large" });
  return { rows, problems, columns: { date, amount, header, total } };
}

/** Months with payments, newest first: ["2026-12", "2026-11"]. */
export function monthsOf(rows: PaymentRow[]): string[] {
  return [...new Set(rows.map((r) => r.date.slice(0, 7)))].sort().reverse();
}

/** The report period for a month: its first to its last day, but never before the oldest day a report can value
 * (earliestDate) and never after today (a month still running ends today). */
export function monthRange(month: string, today: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const from = `${month}-01`, to = `${month}-${String(last).padStart(2, "0")}`;
  const earliest = earliestDate(today);
  return { from: from < earliest ? earliest : from, to: to > today ? today : to };
}

/** What is sent to the server: one "YYYY-MM-DD,amount" line per payment, oldest first. Nothing else. */
export function normalizedCsv(rows: PaymentRow[]): string {
  return rows.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.line - b.line))
    .map((r) => `${r.date},${zatToZec(r.zat)}`).join("\n");
}
