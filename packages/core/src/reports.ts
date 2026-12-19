// Esep for hire (gap G9b): a creator who is not this server's operator buys one Esep report for a small shielded
// payment. They upload a CSV of payments they received (date and ZEC amount only), pay a one-off address of this
// server's watch wallet, and once the payment has 1 confirmation the server values the rows in tenge, runs Esep on
// them (the same prompt, schema, number check, repair and Overpay port as the dashboard: esep.ts runEsepPayload) and
// shows the report at /esep/r/<token>. The rows, what the AI saw and the report are deleted 7 days after the report,
// or, when no report is made within 24 hours of payment, at once with a refund note for the operator (REPORT_PAID_MAX_SEC).
// The AI call's ai_runs row keeps no payload hash and no output for these runs (kind "esep_report"): only the period,
// regime, language, model, cost and ok flag, so the operator's AI spend stays complete.
//
// Address indexes. Report orders use the watch wallet at ADDRESS_INDEX_OFFSET + REPORT_INDEX_SHIFT + n (2,001,001 and
// up with the default offset). Not offset + 900,000: db.ts nextAddressIndex reads every paid index up to offset +
// 1,000,000 as another database's pass and would move the next pass number above it. Above that span the pass
// allocator never looks, receipts.ts finds no pass at the index (pass_id NULL), and settlePasses values the payment as
// "other income": report revenue lands in the operator's own ledger and Esep like any other income.
//
// Matching is by diversifier index, as for passes (docs/zcash.md §4); the memo "Esep report N" is only for the payer.
// The order's rows never enter the operator's ledger: they are the customer's income, not the operator's.
//
// Jobs (apps/server/src/jobs/scheduler.ts): syncReportOrders every few seconds (payments, expiry, deletion; no network)
// and runPaidReports once a minute (CoinGecko, the NBK and Overpay), so a slow run never makes the quick job stale.
import type { Ctx } from "./ports.ts";
import type { Db } from "./db.ts";
import { AppError, logEvent, newToken } from "./common.ts";
import { all, kvGet, one, run, tx } from "./db.ts";
import { almatyDate, iso, tiynToKzt, zatToTiyn, zatToZec, zecToZat } from "./money.ts";
import { computeTax, REGIMES, TAX_NOTES, type RegimeId } from "./tax-kz.ts";
import { runEsepPayload, type EsepReportT, type Lang } from "./esep.ts";
import { insertSimulatedReceipt, pollWallet } from "./receipts.ts";
import { zip321 } from "./zip321.ts";

// ---------------------------------------------------------------- limits
/** Report addresses: ADDRESS_INDEX_OFFSET + this + n. Above db.ts INDEX_SPAN (1,000,000), so passes never see them. */
export const REPORT_INDEX_SHIFT = 2_000_000;
/** Receipts above the report base by more than this are not ours (same idea as db.ts INDEX_SPAN). */
const REPORT_INDEX_SPAN = 1_000_000;
/** Room left above a paid report index this database did not hand out (a database reset), as db.ts FOREIGN_GAP. */
const REPORT_INDEX_GAP = 1000;

/** 0.001 ZEC (TAZ on testnet) when ESEP_REPORT_PRICE_ZAT is not set. */
export const DEFAULT_REPORT_PRICE_ZAT = 100_000;
export const REPORT_MAX_ROWS = 500;
/** A report covers at most this many days (a calendar month): each day is one rate lookup at CoinGecko and the NBK. */
export const REPORT_MAX_DAYS = 31;
/** The normalized CSV the web page sends ("YYYY-MM-DD,amount" per line): 500 rows of the longest amount fit, and the
 * request stays under the API's 16 KB body limit (apps/server/src/http/app.ts MAX_BODY_BYTES). */
export const REPORT_MAX_CSV_CHARS = 15_500;
/** One row, and all rows together, at most this many ZEC: keeps the tenge and tax sums exact in a JS number. */
export const REPORT_MAX_ZEC = 100_000;
/** Rows, payload and report are deleted this long after the report is ready (or the order failed or expired). */
export const REPORT_KEEP_SEC = 7 * 86400;
/** An order nobody paid is closed, and its rows deleted, this long after it was made (a checkout, not storage). */
export const REPORT_UNPAID_SEC = 2 * 3600;
/** An order whose payment never confirms (dropped from the mempool: a Zcash transaction expires after about 40
 * blocks) closes this long after it was made, so its rows never stay. */
export const REPORT_OPEN_MAX_SEC = 3 * REPORT_UNPAID_SEC;
/** A paid order that has no report this long after its payment (or after the operator's retry) is closed as failed
 * and its rows deleted at once, so they never wait without a deadline (PRIV-2): for example while this hour's AI budget
 * stays used up. The operator sends the payment back. Tries and rate lookups take minutes, so a day is far past them. */
export const REPORT_PAID_MAX_SEC = 24 * 3600;
/** last_error of an order closed by REPORT_PAID_MAX_SEC: the refund note the operator reads. */
export const REPORT_NOT_RUN = "not run within 24 hours of payment: rows deleted; send the payment back to the customer";
/** Orders made in the last hour that still wait for payment; more are refused until some are paid or the hour
 * passes. Uploads cost nothing: one client IP makes at most 600 orders an hour (app.ts, 10 a minute), so it cannot
 * reach this alone, and since an unpaid order lives REPORT_UNPAID_SEC the stored uploads stay under 2000 × 15.5 KB. */
export const REPORT_MAX_OPEN = 1000;
/** Payments older than this many days (today included) are refused: CoinGecko's free API serves daily prices for
 * the past 365 days only, and an older day would be valued at a stale rate. */
export const REPORT_MAX_AGE_DAYS = 365;
/** A report that fails (rates or AI unavailable) is tried again, with a growing wait, this many times in all. */
const MAX_TRIES = 5;
/** A run that never finished (the process stopped mid-call) is tried again after this. */
const RUN_STALE_SEC = 600;
/** Rate lookups of one run stop after this long; the next run goes on from the days already stored (rates.ts caches
 * every fetched day), so one run stays short and the job is never seen as stuck by /api/health. */
const RATES_BUDGET_SEC = 45;
/** Report runs start only while all AI spend of the last hour is under this share of AI_MAX_CENTS_PER_HOUR, so a
 * burst of paid reports never spends the hourly cap that deal drafting (terms.ts) also needs. */
const REPORT_AI_SHARE = 0.5;
/** The first Zcash block (mainnet launch, 28 Oct 2016): no payment can be older. */
const ZCASH_LAUNCH = "2016-10-28";
/** Uploaded rows sent to the AI one by one up to this many (esep.ts MAX_ROWS); beyond it only the totals go. */
const PAYLOAD_MAX_ROWS = 200;

export type ReportStatus = "awaiting" | "seen" | "partial" | "paid" | "running" | "done" | "failed" | "expired";
const OPEN: ReportStatus[] = ["awaiting", "seen", "partial"];

/** ESEP_REPORT_PRICE_ZAT from the config (config.ts), or the default. */
export function reportPriceZat(cfg: Ctx["cfg"]): number {
  const v = (cfg as { ESEP_REPORT_PRICE_ZAT?: unknown }).ESEP_REPORT_PRICE_ZAT;
  return typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : DEFAULT_REPORT_PRICE_ZAT;
}

// ---------------------------------------------------------------- table (db.ts calls this from migrate())
/**
 * Creates report_orders if it is missing. Idempotent: run at every start, changes nothing the second time.
 * No personal data: the rows hold dates and ZEC amounts only (no names, addresses, txids or memos), and they, their
 * total, the payload and the report are cleared REPORT_KEEP_SEC after the report. What stays for the operator: the
 * order number, period, regime, row count, the price paid and the AI cost.
 */
export function migrateReports(db: Db): void {
  db.exec(`CREATE TABLE IF NOT EXISTS report_orders (
  id INTEGER PRIMARY KEY,                -- the order number people see ("Esep report 7")
  token TEXT UNIQUE NOT NULL,            -- opens /esep/r/<token>
  addr_index INTEGER UNIQUE NOT NULL,    -- watch wallet: ADDRESS_INDEX_OFFSET + REPORT_INDEX_SHIFT + n
  address TEXT NOT NULL,
  price_zat INTEGER NOT NULL,
  regime TEXT NOT NULL,
  lang TEXT NOT NULL,
  period_from TEXT NOT NULL,
  period_to TEXT NOT NULL,
  row_count INTEGER NOT NULL,
  rows_zat INTEGER NOT NULL,             -- sum of the uploaded amounts; 0 once the rows are deleted
  rows_json TEXT,                        -- [[date, zat], …]; NULL once deleted
  status TEXT NOT NULL,                  -- awaiting|seen|partial|paid|running|done|failed|expired
  paid_zat INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT,                     -- exactly what the AI saw; NULL once deleted
  report_json TEXT,                      -- the report; NULL once deleted
  cost_cents REAL NOT NULL DEFAULT 0,    -- Overpay spend for this report, fractional cents
  ai_simulated INTEGER NOT NULL DEFAULT 0,
  fallback INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,   -- AI calls of the run that made the report
  tries INTEGER NOT NULL DEFAULT 0,      -- runs started that counted as a try
  rates_ok INTEGER NOT NULL DEFAULT 0,   -- most days a run valued at a fresh rate (progress of the rate lookups)
  last_error TEXT,
  created_at INTEGER NOT NULL,
  paid_at INTEGER,
  run_started_at INTEGER,
  done_at INTEGER,
  delete_at INTEGER NOT NULL,            -- when rows, payload and report go
  deleted_at INTEGER
)`);
  // A table made by an earlier version of this function: add what it lacks (never drops or rewrites a row).
  const cols = new Set((db.prepare("PRAGMA table_info(report_orders)").all() as { name: string }[]).map((c) => c.name));
  if (!cols.has("rates_ok")) {
    try { db.exec("ALTER TABLE report_orders ADD COLUMN rates_ok INTEGER NOT NULL DEFAULT 0"); } catch (e) {
      if (!/duplicate column/i.test(String((e as Error).message))) throw e; // another process added it first
    }
  }
  db.exec("CREATE INDEX IF NOT EXISTS report_orders_status ON report_orders(status)");
}

interface OrderRow {
  id: number; token: string; addr_index: number; address: string; price_zat: number; regime: string; lang: string;
  period_from: string; period_to: string; row_count: number; rows_zat: number; rows_json: string | null; status: ReportStatus;
  paid_zat: number; payload_json: string | null; report_json: string | null; cost_cents: number; ai_simulated: number;
  fallback: number; attempts: number; tries: number; rates_ok: number; last_error: string | null; created_at: number; paid_at: number | null;
  run_started_at: number | null; done_at: number | null; delete_at: number; deleted_at: number | null;
}

// ---------------------------------------------------------------- CSV
export type CsvProblem =
  | "empty" | "too_long" | "too_many_rows" | "columns" | "formula" | "date" | "future_date" | "old_date"
  | "amount" | "negative" | "zero" | "too_large" | "outside_period" | "period" | "period_too_long";

export const CSV_PROBLEM_TEXT: Record<CsvProblem, string> = {
  empty: "No payments found. Each line needs a date and a ZEC amount.",
  too_long: "The file is too large. Send only the date and amount columns.",
  too_many_rows: `At most ${REPORT_MAX_ROWS} payments per report.`,
  columns: "Each line needs exactly two values: a date and a ZEC amount.",
  formula: "A value starts with =, +, -, @ or a tab, which spreadsheets run as a formula. Remove it.",
  date: "The date is not valid. Use YYYY-MM-DD or DD.MM.YYYY.",
  future_date: "The date is in the future.",
  old_date: `The date is more than ${REPORT_MAX_AGE_DAYS} days ago: daily ZEC prices are only available for the last ${REPORT_MAX_AGE_DAYS} days.`,
  amount: "The amount is not valid. Use ZEC with a dot or comma and at most 8 decimals, like 0.05.",
  negative: "The amount is negative. List only payments you received.",
  zero: "The amount is zero.",
  too_large: `Amounts are limited to ${REPORT_MAX_ZEC} ZEC per payment and per report.`,
  outside_period: "The date is outside the report period.",
  period: "The report period is not valid.",
  period_too_long: `A report covers at most ${REPORT_MAX_DAYS} days. Split the file by month.`,
};

export interface CsvRow { date: string; zat: number }
export interface CsvResult { rows: CsvRow[]; problems: { line: number; problem: CsvProblem }[]; from: string | null; to: string | null }

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar day: Date.parse rolls 2026-02-30 over to 2 March and gives NaN for month 13, so both fail here. */
const validDate = (s: string): boolean => {
  if (!DATE_RE.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
};
const daysBetween = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const addDays = (date: string, n: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** The oldest payment day a report values: REPORT_MAX_AGE_DAYS back from `today` (today included), never before Zcash. */
export function earliestReportDate(today: string): string {
  const d = addDays(today, -(REPORT_MAX_AGE_DAYS - 1));
  return d < ZCASH_LAUNCH ? ZCASH_LAUNCH : d;
}

/** "2026-12-05" or "05.12.2026" → "2026-12-05"; anything else null. */
function readDate(cell: string): string | null {
  const dmy = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(cell);
  const d = dmy ? `${dmy[3]}-${dmy[2]}-${dmy[1]}` : cell;
  return validDate(d) ? d : null;
}

/** One cell without its surrounding spaces and double quotes ("" inside quotes is one "). Tabs are kept, so a
 * leading tab is still seen by the formula check. */
function unquote(cell: string): string {
  const t = cell.replace(/^ +| +$/g, "");
  return (t.length >= 2 && t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1).replace(/""/g, '"') : t).replace(/^ +/, "");
}

/** The separator that splits `sample` into a date and more; else a tab, ";" or "," as present. */
function pickSeparator(sample: string): string {
  for (const s of [",", ";", "\t"]) {
    const cells = splitLine(sample, s);
    if (cells.length >= 2 && readDate(unquote(cells[0]!).trim())) return s;
  }
  return sample.includes("\t") ? "\t" : sample.includes(";") ? ";" : ",";
}

/** Splits one line on `sep`, keeping separators inside double quotes. */
function splitLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') { quoted = !quoted; cur += ch; continue; }
    if (ch === sep && !quoted) { out.push(cur); cur = ""; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}

/**
 * Reads an uploaded list of received payments. Format (the web page sends the normalized form "YYYY-MM-DD,amount"):
 * - one payment per line: a date (YYYY-MM-DD or DD.MM.YYYY, Almaty calendar day) and a ZEC amount (at most 8 decimals,
 *   dot decimal; a comma decimal only when the separator is ";" or a tab);
 * - separator ",", ";" or a tab (from the first data line); cells may be in double quotes; blank lines are skipped;
 *   the first line may be a header with no digits in it ("date,zec").
 * Refused, per line: other column counts, a cell that a spreadsheet would run as a formula (starts with = + - @ or a
 * tab: CSV injection), a bad or future date or one older than REPORT_MAX_AGE_DAYS, a negative, zero or malformed amount,
 * more than REPORT_MAX_ROWS rows, more than REPORT_MAX_ZEC in a row or in all. With `from`/`to` (the report period)
 * every row must be inside it; without them the period is the first to the last date. A `to` after today is read as
 * today (a month still running). The period is at most REPORT_MAX_DAYS days and starts no earlier than the oldest day.
 * Pure: `today` is the Almaty date of now. Never throws; `problems` lists what is wrong, line 0 for the whole file.
 */
export function parseReportCsv(text: string, opts: { today: string; from?: string; to?: string }): CsvResult {
  const problems: CsvResult["problems"] = [];
  const done = (rows: CsvRow[], from: string | null, to: string | null): CsvResult => ({ rows, problems, from, to });
  const earliest = earliestReportDate(opts.today);
  const optTo = opts.to !== undefined && validDate(opts.to) && opts.to > opts.today ? opts.today : opts.to;
  if (text.length > REPORT_MAX_CSV_CHARS) { problems.push({ line: 0, problem: "too_long" }); return done([], null, null); }

  const lines = text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  const firstData = lines.findIndex((l) => l.trim() !== "");
  let start = firstData;
  if (firstData >= 0 && !/\d/.test(lines[firstData]!) && /\p{L}/u.test(lines[firstData]!)) { // a header ("date,zec")
    if (/(?:^|[,;\t])\s*"?\s*[=+\-@]/.test(lines[firstData]!)) { problems.push({ line: firstData + 1, problem: "formula" }); return done([], null, null); }
    start = firstData + 1;
  }
  const sample = lines.slice(Math.max(0, start)).find((l) => l.trim() !== "") ?? "";
  const sep = pickSeparator(sample);
  const amountRe = sep === "," ? /^\d{1,8}(?:\.\d{1,8})?$/ : /^\d{1,8}(?:[.,]\d{1,8})?$/;

  const rows: CsvRow[] = [];
  const max = REPORT_MAX_ZEC * 100_000_000;
  let total = 0;
  for (let i = Math.max(0, start); i < lines.length && firstData >= 0; i++) {
    const raw = lines[i]!;
    if (raw.trim() === "") continue;
    const line = i + 1;
    if (rows.length >= REPORT_MAX_ROWS) { problems.push({ line, problem: "too_many_rows" }); break; }
    const cells = splitLine(raw.replace(/[ \r]+$/, ""), sep);
    if (cells.length === 3 && cells[2]!.trim() === "") cells.pop(); // a trailing separator
    if (cells.length !== 2) { problems.push({ line, problem: "columns" }); continue; }
    const [rawDate, rawAmount] = cells.map(unquote) as [string, string];
    // CSV injection: a cell that starts with =, +, @, a tab or CR (inside quotes too, after spaces) is run by
    // spreadsheets. A minus first is a negative amount when the rest is a number, else a formula ("-2+3", "-cmd").
    const formula = (c: string) => /^[=+@\t\r]/.test(c) || (/^-/.test(c) && !/^-\d+(?:[.,]\d+)?$/.test(c));
    if (formula(rawDate) || formula(rawAmount)) { problems.push({ line, problem: "formula" }); continue; }
    const dateCell = rawDate.trim(), amountCell = rawAmount.trim();
    const date = readDate(dateCell);
    if (!date) { problems.push({ line, problem: "date" }); continue; }
    if (date > opts.today) { problems.push({ line, problem: "future_date" }); continue; }
    if (date < earliest) { problems.push({ line, problem: "old_date" }); continue; }
    if (/^-/.test(amountCell)) { problems.push({ line, problem: "negative" }); continue; }
    if (!amountRe.test(amountCell)) { problems.push({ line, problem: "amount" }); continue; }
    const zat = zecToZat(amountCell.replace(",", "."));
    if (zat === 0) { problems.push({ line, problem: "zero" }); continue; }
    if (zat > max) { problems.push({ line, problem: "too_large" }); continue; }
    if ((opts.from && date < opts.from) || (optTo && date > optTo)) { problems.push({ line, problem: "outside_period" }); continue; }
    total += zat;
    rows.push({ date, zat });
  }
  if (rows.length === 0 && problems.length === 0) problems.push({ line: 0, problem: "empty" });
  if (total > max) problems.push({ line: 0, problem: "too_large" });

  const dates = rows.map((r) => r.date).sort();
  const from = opts.from ?? dates[0] ?? null;
  const to = optTo ?? dates.at(-1) ?? null;
  if ((opts.from !== undefined && !validDate(opts.from)) || (optTo !== undefined && !validDate(optTo)) || (from && to && from > to) || (from && from < earliest)) {
    problems.push({ line: 0, problem: "period" });
  } else if (from && to && daysBetween(from, to) + 1 > REPORT_MAX_DAYS) {
    problems.push({ line: 0, problem: "period_too_long" });
  }
  return done(rows, from, to);
}

/** "Line 3: The date is not valid…", for AppError messages. */
export function csvProblemMessage(p: { line: number; problem: CsvProblem }): string {
  return p.line > 0 ? `Line ${p.line}: ${CSV_PROBLEM_TEXT[p.problem]}` : CSV_PROBLEM_TEXT[p.problem];
}

// ---------------------------------------------------------------- orders
const reportBase = (ctx: Ctx): number => ctx.cfg.ADDRESS_INDEX_OFFSET + REPORT_INDEX_SHIFT;

/** Next free report index: above every report index this database handed out and every one the wallet was paid at
 * (a reset database must not hand out a paid address again; then REPORT_INDEX_GAP is left above it). */
export function nextReportIndex(ctx: Ctx): number {
  const base = reportBase(ctx);
  const own = one<{ m: number | null }>(ctx.db, "SELECT MAX(addr_index) AS m FROM report_orders")?.m ?? 0;
  const seen = one<{ m: number | null }>(ctx.db,
    "SELECT MAX(addr_index) AS m FROM receipts WHERE wallet = 'watch' AND addr_index > ? AND addr_index <= ?", base, base + REPORT_INDEX_SPAN)?.m ?? 0;
  const top = Math.max(own, base);
  return seen > top ? seen + REPORT_INDEX_GAP + 1 : top + 1;
}

const memoOf = (o: Pick<OrderRow, "id">) => `Esep report ${o.id}`;
const isRegime = (v: unknown): v is RegimeId => typeof v === "string" && Object.hasOwn(REGIMES, v);
const isLang = (v: unknown): v is Lang => v === "ru" || v === "en" || v === "kk";

export interface NewReportOrder { csv: string; regime: string; lang: string; from?: string; to?: string }

/**
 * POST /api/esep/orders. Validates the rows again (the browser already did), then makes an order with its own address
 * on the watch wallet. Throws AppError "invalid" with the first problem ("Line 3: …"), "unavailable" when
 * REPORT_MAX_OPEN orders made in the last hour are still waiting for payment.
 */
export async function createReportOrder(ctx: Ctx, input: NewReportOrder): Promise<{ token: string; number: number; url: string }> {
  if (!isRegime(input.regime)) throw new AppError("invalid", "Unknown tax regime.");
  if (!isLang(input.lang)) throw new AppError("invalid", "Unknown language.");
  if (typeof input.csv !== "string") throw new AppError("invalid", "CSV text is required.");
  const now = ctx.clock.now();
  const parsed = parseReportCsv(input.csv, { today: almatyDate(now), from: input.from, to: input.to });
  if (parsed.problems.length) throw new AppError("invalid", csvProblemMessage(parsed.problems[0]!));
  const open = one<{ n: number }>(ctx.db,
    `SELECT COUNT(*) AS n FROM report_orders WHERE status IN (${OPEN.map(() => "?").join(",")}) AND created_at > ?`, ...OPEN, now - 3600)?.n ?? 0;
  if (open >= REPORT_MAX_OPEN) throw new AppError("unavailable", "Too many reports are waiting for payment. Try again later.");

  // A new database reads the wallet's whole history first, so a paid index from before a reset is never reused.
  if (kvGet(ctx.db, "cursor:watch") === null) await pollWallet(ctx, "watch");
  const rows = parsed.rows.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const rowsZat = rows.reduce((a, r) => a + r.zat, 0);
  const token = newToken();
  for (let attempt = 0; ; attempt++) {
    const index = nextReportIndex(ctx);
    const address = await ctx.watch.addressAt(index);
    try {
      const id = tx(ctx.db, () => {
        const r = run(ctx.db,
          `INSERT INTO report_orders(token, addr_index, address, price_zat, regime, lang, period_from, period_to, row_count, rows_zat, rows_json, status, created_at, delete_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?, 'awaiting', ?, ?)`,
          token, index, address, reportPriceZat(ctx.cfg), input.regime, input.lang, parsed.from!, parsed.to!, rows.length, rowsZat,
          JSON.stringify(rows.map((x) => [x.date, x.zat])), now, now + REPORT_UNPAID_SEC);
        logEvent(ctx, { type: "report.created", data: { order: r.lastId, rows: rows.length } });
        return r.lastId;
      });
      return { token, number: id, url: `${ctx.cfg.PUBLIC_BASE_URL}/esep/r/${token}` };
    } catch (e) {
      // Two orders made at once can read the same next index while the wallet answers addressAt: take the next one.
      if (attempt < 5 && /UNIQUE/i.test(e instanceof Error ? e.message : "") && /addr_index/.test(e instanceof Error ? e.message : "")) continue;
      throw e;
    }
  }
}

function orderByToken(ctx: Ctx, token: string): OrderRow | null {
  if (typeof token !== "string" || token.length < 16 || token.length > 64) return null;
  return one<OrderRow>(ctx.db, "SELECT * FROM report_orders WHERE token = ?", token) ?? null;
}

interface PayRow { zat: number; confirmations: number; seen_at: number; simulated: number }
function paymentsOf(ctx: Ctx, o: OrderRow): PayRow[] {
  return all<PayRow>(ctx.db,
    "SELECT zat, confirmations, seen_at, simulated FROM receipts WHERE wallet = 'watch' AND addr_index = ? AND historical = 0 AND confirmations >= 0 ORDER BY seen_at, rowid",
    o.addr_index);
}

/**
 * Moves an open order along from its receipts: awaiting → seen (0 conf) → partial → paid (≥ 1 conf, full price).
 * On payment delete_at becomes the run deadline (REPORT_PAID_MAX_SEC), which the page shows until the report is made.
 */
function syncPayment(ctx: Ctx, o: OrderRow): OrderRow {
  if (!OPEN.includes(o.status)) return o;
  const pays = paymentsOf(ctx, o);
  const paid = pays.filter((p) => p.confirmations >= 1).reduce((a, p) => a + p.zat, 0);
  const pending = pays.some((p) => p.confirmations === 0);
  const now = ctx.clock.now();
  const status: ReportStatus = paid >= o.price_zat ? "paid" : paid > 0 ? "partial" : pending ? "seen" : "awaiting";
  if (status === o.status && paid === o.paid_zat) return o;
  tx(ctx.db, () => {
    const ch = run(ctx.db,
      `UPDATE report_orders SET status = ?, paid_zat = ?, paid_at = CASE WHEN ? = 'paid' THEN ? ELSE paid_at END,
         delete_at = CASE WHEN ? = 'paid' THEN ? ELSE delete_at END WHERE id = ? AND status = ?`,
      status, paid, status, now, status, now + REPORT_PAID_MAX_SEC, o.id, o.status).changes;
    if (ch && status === "paid") logEvent(ctx, { type: "report.paid", data: { order: o.id } });
  });
  return one<OrderRow>(ctx.db, "SELECT * FROM report_orders WHERE id = ?", o.id)!;
}

// ---------------------------------------------------------------- what the AI sees
const UPLOADED: Record<Lang, string> = { en: "Uploaded payments", ru: "Загруженные платежи", kk: "Жүктелген төлемдер" };
const kzt = (tiyn: number): number => Number(tiynToKzt(tiyn));

function isoWeek(date: string): string { // same as esep.ts
  const d = new Date(`${date}T00:00:00Z`);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const y = d.getUTCFullYear();
  const w = Math.ceil(((d.getTime() - Date.UTC(y, 0, 1)) / 86_400_000 + 1) / 7);
  return `${y}-W${String(w).padStart(2, "0")}`;
}

/** Rate lookups stopped before every day had a fresh rate: `ok` days did. The job goes on later (runReport). */
class RatesPending extends Error {
  constructor(readonly ok: number, readonly reason: "stale" | "budget") { super(reason === "stale" ? "exchange rates unavailable" : "exchange rates still loading"); }
}

/** For uploaded lists: the dashboard's pass fields do not exist here, and the AI must not invent them. */
const UPLOAD_NOTE = "This is an uploaded list of received payments: there is no subscriber, plan or renewal data. Do not mention subscribers, new members or renewals.";

/**
 * The exact JSON the AI sees for an uploaded list, in the dashboard payload's shape (esep.ts buildEsepPayload) without
 * its pass fields (new members, renewals), which a list of dates and amounts cannot tell. Each row is valued at its
 * own day's ZEC/USD (CoinGecko) × USD/KZT (NBK), the dashboard's rule. Dates and amounts only: nothing else exists.
 * Throws AppError "unavailable" when a rate is missing and none is stored (the job tries again later).
 * In the job (`final: false`) a stale rate (rates.ts served a stored day because the fetch failed) or a lookup that
 * ran past RATES_BUDGET_SEC throws RatesPending, so a paid report is never valued at a wrong day's rate while a later
 * try can still fetch it; the last try (`final: true`, the default) takes a stale rate and the report flags it.
 */
export async function buildReportPayload(
  ctx: Ctx, o: Pick<OrderRow, "period_from" | "period_to" | "regime" | "lang">, rows: CsvRow[], opts: { final?: boolean } = {},
): Promise<Record<string, unknown>> {
  if (!isRegime(o.regime) || !isLang(o.lang)) throw new AppError("invalid", "Unknown tax regime or language.");
  const lang = o.lang, rule = REGIMES[o.regime];
  const final = opts.final ?? true;
  const started = ctx.clock.now();
  const rates = new Map<string, { z: number; u: number; stale: boolean }>();
  let ok = 0;
  for (const d of [...new Set(rows.map((r) => r.date))].sort()) { // one day at a time: gentle on CoinGecko's free API
    if (ctx.clock.now() - started > RATES_BUDGET_SEC) throw new RatesPending(ok, "budget");
    const [z, u] = await Promise.all([ctx.rates.zecUsdOn(d), ctx.rates.usdKztOn(d)]);
    const stale = z.stale || u.stale;
    if (stale && !final) throw new RatesPending(ok, "stale");
    if (!stale) ok++;
    rates.set(d, { z: z.micros, u: u.micros, stale });
  }
  const items = rows.map((r) => { const x = rates.get(r.date)!; return { ...r, tiyn: zatToTiyn(r.zat, x.z, x.u), stale: x.stale }; });
  const total = items.reduce((a, i) => a + i.tiyn, 0);
  const totalZat = items.reduce((a, i) => a + i.zat, 0);
  const monthly: Record<string, number> = {};
  const weeks = new Map<string, number>();
  for (const i of items) {
    monthly[i.date.slice(0, 7)] = (monthly[i.date.slice(0, 7)] ?? 0) + i.tiyn;
    weeks.set(isoWeek(i.date), (weeks.get(isoWeek(i.date)) ?? 0) + i.tiyn);
  }
  const tax = computeTax(o.regime, total, { monthlyIncomeTiyn: monthly, anyStaleRate: items.some((i) => i.stale), testnet: ctx.cfg.NETWORK === "testnet" });
  const payload: Record<string, unknown> = {
    lang,
    period: { from: o.period_from, to: o.period_to, timezone: "Asia/Almaty" },
    network: ctx.cfg.NETWORK,
    source: "uploaded list of received payments: dates and ZEC amounts only",
    valuation: "ZEC/USD (CoinGecko, daily) × USD/KZT (National Bank of Kazakhstan, official) on each payment's day",
    regime: {
      id: rule.id, label: rule.label[lang], rate: tax.rateBps / 10_000,
      monthly_limit_kzt: rule.monthlyLimitTiyn !== null ? kzt(rule.monthlyLimitTiyn) : null, filing: rule.filing,
    },
    computed: { income_kzt: kzt(total), income_zec: zatToZec(totalZat), tax_kzt: kzt(tax.taxTiyn), payments: items.length, flags: tax.flags },
    notes: [...TAX_NOTES, UPLOAD_NOTE],
    by_plan: [{ plan: UPLOADED[lang], price_kzt: null, payments: items.length, income_kzt: kzt(total) }],
    by_week: [...weeks.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([week, t]) => ({ week, income_kzt: kzt(t) })),
  };
  if (items.length <= PAYLOAD_MAX_ROWS) payload.payments = items.map((i) => ({ date: i.date, plan: UPLOADED[lang], zec: zatToZec(i.zat), kzt: kzt(i.tiyn) }));
  return payload;
}

// ---------------------------------------------------------------- the jobs
export interface ReportSyncResult { paid: number; expired: number; deleted: number }
export interface ReportRunResult { done: number; retried: number; failed: number; queued: number }
export type ReportJobResult = ReportSyncResult & ReportRunResult;

const expire = (ctx: Ctx, o: OrderRow, now: number, data: Record<string, unknown>): number => tx(ctx.db, () => {
  const ch = run(ctx.db, "UPDATE report_orders SET status = 'expired', rows_json = NULL, rows_zat = 0, deleted_at = ? WHERE id = ? AND status = ?",
    now, o.id, o.status).changes;
  if (ch) logEvent(ctx, { type: "report.expired", data: { order: o.id, ...data } });
  return ch;
});

/**
 * The quick job (every few seconds, no network): open orders follow their receipts (syncPayment); an order nobody paid
 * closes after REPORT_UNPAID_SEC, a part-paid one then too once nothing is in flight, and any open order after
 * REPORT_OPEN_MAX_SEC (a payment that never confirmed); closed orders lose their rows. A paid order with no report
 * REPORT_PAID_MAX_SEC after payment fails with a refund note (closeUnrunReports). Then rows, payload and report of
 * finished orders go at delete_at (REPORT_KEEP_SEC after the report). Idempotent.
 */
export function syncReportOrders(ctx: Ctx): ReportSyncResult {
  const out: ReportSyncResult = { paid: 0, expired: 0, deleted: 0 };
  const now = ctx.clock.now();
  for (const o of all<OrderRow>(ctx.db, `SELECT * FROM report_orders WHERE status IN (${OPEN.map(() => "?").join(",")}) ORDER BY id`, ...OPEN)) {
    const s = syncPayment(ctx, o);
    if (s.status === "paid") out.paid++;
    // Nobody paid: close it. A part-paid order closes then too unless a payment is in flight (its money stays income;
    // the operator can send it back). A payment stuck at 0 confirmations never keeps the rows past REPORT_OPEN_MAX_SEC.
    else if (s.created_at + REPORT_OPEN_MAX_SEC <= now) out.expired += expire(ctx, s, now, { stuck: true });
    else if (s.status === "awaiting" && s.delete_at <= now) out.expired += expire(ctx, s, now, {});
    else if (s.status === "partial" && s.delete_at <= now && !paymentsOf(ctx, s).some((p) => p.confirmations === 0)) out.expired += expire(ctx, s, now, { partial: true });
  }
  closeUnrunReports(ctx, now);
  out.deleted = deleteDueReports(ctx);
  return out;
}

/**
 * PRIV-2: a paid order still without a report at its deadline (delete_at, REPORT_PAID_MAX_SEC after payment or the
 * operator's retry) is closed as failed with the refund note REPORT_NOT_RUN, and deleteDueReports then clears its rows
 * in the same pass. A run in progress is left alone unless it is stale (the process stopped mid-call). The paid_at
 * term spares orders paid before this rule, whose delete_at is still the unpaid deadline: they get the full day too.
 */
function closeUnrunReports(ctx: Ctx, now: number): void {
  const stuck = all<{ id: number; tries: number }>(ctx.db,
    `SELECT id, tries FROM report_orders
      WHERE (status = 'paid' OR (status = 'running' AND run_started_at < ?)) AND delete_at <= ? AND paid_at IS NOT NULL AND paid_at + ? <= ?`,
    now - RUN_STALE_SEC, now, REPORT_PAID_MAX_SEC, now);
  for (const o of stuck) {
    tx(ctx.db, () => {
      const ch = run(ctx.db,
        "UPDATE report_orders SET status = 'failed', last_error = ?, delete_at = ? WHERE id = ? AND status IN ('paid', 'running')",
        REPORT_NOT_RUN, now, o.id).changes;
      if (ch) logEvent(ctx, { type: "report.failed", data: { order: o.id, tries: o.tries, notRunInTime: true, refundDue: true } });
    });
    ctx.log.warn("esep report not run in time: closed, rows deleted, payment to be sent back", { order: o.id });
  }
}

/** True while all AI spend (ai_runs, every kind) of the last hour is under REPORT_AI_SHARE of AI_MAX_CENTS_PER_HOUR. */
export function reportAiBudgetLeft(ctx: Ctx, now = ctx.clock.now()): boolean {
  const spent = one<{ s: number | null }>(ctx.db, "SELECT SUM(cost_cents) AS s FROM ai_runs WHERE created_at > ?", now - 3600)?.s ?? 0;
  return spent < ctx.cfg.AI_MAX_CENTS_PER_HOUR * REPORT_AI_SHARE;
}

/**
 * The slow job (once a minute: CoinGecko, the NBK and Overpay). A run left "running" by a stopped process goes back to
 * "paid"; then up to `maxRuns` paid orders are valued and run through Esep, while the hourly AI budget lasts (else they
 * wait, untouched, and count as `queued`). A failure waits 1, 4, 9, 16 min before the next try and after MAX_TRIES the
 * order is "failed"; rate lookups that made progress go on at the next run without counting as a try.
 */
export async function runPaidReports(ctx: Ctx, opts: { maxRuns?: number } = {}): Promise<ReportRunResult> {
  const out: ReportRunResult = { done: 0, retried: 0, failed: 0, queued: 0 };
  const now = ctx.clock.now();
  run(ctx.db, "UPDATE report_orders SET status = 'paid' WHERE status = 'running' AND run_started_at < ?", now - RUN_STALE_SEC);
  const due = all<OrderRow>(ctx.db,
    "SELECT * FROM report_orders WHERE status = 'paid' AND (run_started_at IS NULL OR run_started_at + 60 * tries * tries <= ?) ORDER BY paid_at, id LIMIT ?",
    now, Math.max(1, opts.maxRuns ?? 1));
  for (const [i, o] of due.entries()) {
    if (!reportAiBudgetLeft(ctx)) { out.queued += due.length - i; break; }
    const r = await runReport(ctx, o);
    if (r === "done") out.done++; else if (r === "failed") out.failed++; else if (r === "retry") out.retried++;
  }
  return out;
}

/** Both jobs once, quick part first (tests, scripts). */
export async function processReportOrders(ctx: Ctx, opts: { maxRuns?: number } = {}): Promise<ReportJobResult> {
  const sync = syncReportOrders(ctx);
  return { ...sync, ...(await runPaidReports(ctx, opts)) };
}

/** last_error of an order whose rate lookups go on at the next run (not a failure): the page shows "queued". */
const RATES_LOADING = "queued: exchange rates still loading";

async function runReport(ctx: Ctx, o: OrderRow): Promise<"done" | "retry" | "failed" | "skipped"> {
  const started = ctx.clock.now();
  if (run(ctx.db, "UPDATE report_orders SET status = 'running', run_started_at = ?, tries = tries + 1 WHERE id = ? AND status = 'paid'", started, o.id).changes !== 1) return "skipped";
  const tries = o.tries + 1;
  try {
    if (o.rows_json === null) throw new AppError("conflict", "rows are gone");
    const rows = (JSON.parse(o.rows_json) as [string, number][]).map(([date, zat]) => ({ date, zat }));
    const payload = await buildReportPayload(ctx, o, rows, { final: tries >= MAX_TRIES });
    run(ctx.db, "UPDATE report_orders SET payload_json = ? WHERE id = ?", JSON.stringify(payload), o.id); // the page shows it while the AI writes
    const res = await runEsepPayload(ctx, payload, { from: o.period_from, to: o.period_to, regime: o.regime as RegimeId, lang: o.lang as Lang }, "esep_report");
    const now = ctx.clock.now();
    tx(ctx.db, () => {
      run(ctx.db,
        `UPDATE report_orders SET status = 'done', report_json = ?, cost_cents = ?, ai_simulated = ?, fallback = ?, attempts = ?, done_at = ?, delete_at = ?, last_error = NULL
          WHERE id = ? AND status = 'running'`,
        JSON.stringify(res.report), res.costCents, res.simulated ? 1 : 0, res.fallback ? 1 : 0, res.attempts, now, now + REPORT_KEEP_SEC, o.id);
      logEvent(ctx, { type: "report.done", data: { order: o.id, costCents: res.costCents, fallback: res.fallback, simulated: res.simulated } });
    });
    return "done";
  } catch (e) {
    const now = ctx.clock.now();
    // More days have a fresh rate than at any earlier run: go on at the next run, not counted as a try. Terminates:
    // rates_ok only grows, and a run with no progress counts.
    if (e instanceof RatesPending && e.ok > o.rates_ok) {
      run(ctx.db, "UPDATE report_orders SET status = 'paid', tries = tries - 1, rates_ok = ?, last_error = ? WHERE id = ? AND status = 'running'",
        e.ok, RATES_LOADING, o.id);
      ctx.log.info("esep report: rates still loading", { order: o.id, days: e.ok, reason: e.reason });
      return "retry";
    }
    const message = e instanceof AppError || e instanceof RatesPending ? e.message.slice(0, 200) : "unexpected error";
    const failed = tries >= MAX_TRIES || (e instanceof AppError && e.code === "conflict");
    run(ctx.db, "UPDATE report_orders SET status = ?, last_error = ?, delete_at = CASE WHEN ? THEN ? ELSE delete_at END WHERE id = ? AND status = 'running'",
      failed ? "failed" : "paid", message, failed ? 1 : 0, now + REPORT_KEEP_SEC, o.id);
    if (failed) logEvent(ctx, { type: "report.failed", data: { order: o.id, tries } });
    ctx.log.warn(failed ? "esep report failed" : "esep report will be retried", { order: o.id, tries, error: message });
    return failed ? "failed" : "retry";
  }
}

/**
 * POST /api/admin/esep/reports/:number/retry: a failed report runs again from scratch (5 more tries), as long as its
 * rows are not deleted yet (REPORT_KEEP_SEC after it failed). The failure page tells the customer to ask for this.
 * It gets a new run deadline, REPORT_PAID_MAX_SEC from now (closeUnrunReports).
 */
export function retryReportOrder(ctx: Ctx, number: number): { number: number; status: ReportStatus } {
  const ch = run(ctx.db,
    `UPDATE report_orders SET status = 'paid', tries = 0, rates_ok = 0, last_error = NULL, run_started_at = NULL, delete_at = ?
      WHERE id = ? AND status = 'failed' AND rows_json IS NOT NULL`,
    ctx.clock.now() + REPORT_PAID_MAX_SEC, number).changes;
  if (!ch) {
    const o = one<{ status: ReportStatus }>(ctx.db, "SELECT status FROM report_orders WHERE id = ?", number);
    if (!o) throw new AppError("not_found", "Report not found.");
    throw new AppError("conflict", o.status === "failed" ? "Its rows are deleted already: it cannot run again." : "Only a failed report can run again.");
  }
  logEvent(ctx, { type: "report.retry", data: { order: number } });
  return { number, status: "paid" };
}

/** Clears rows (and their total), payload and report of finished orders whose delete_at has passed. Returns how many. */
export function deleteDueReports(ctx: Ctx): number {
  const now = ctx.clock.now();
  return tx(ctx.db, () => {
    const ids = all<{ id: number }>(ctx.db,
      `SELECT id FROM report_orders WHERE status IN ('done', 'failed', 'expired') AND delete_at <= ?
         AND (rows_json IS NOT NULL OR payload_json IS NOT NULL OR report_json IS NOT NULL)`, now).map((r) => r.id);
    for (const id of ids) {
      run(ctx.db, "UPDATE report_orders SET rows_json = NULL, rows_zat = 0, payload_json = NULL, report_json = NULL, deleted_at = ? WHERE id = ?", now, id);
      logEvent(ctx, { type: "report.deleted", data: { order: id } });
    }
    return ids.length;
  });
}

// ---------------------------------------------------------------- public DTO
export interface ReportOrderDTO {
  testnet: boolean;
  demo: boolean;
  number: number;
  status: ReportStatus;
  price: { zat: string; zec: string };
  paid: { zat: string; zec: string };
  /** What is left to pay, with its ZIP-321 link; null once paid or closed. */
  pay: { zat: string; zec: string; address: string; uri: string; memo: string } | null;
  period: { from: string; to: string };
  regime: RegimeId;
  lang: Lang;
  rows: number;
  /** Total of the uploaded amounts; null once the rows are deleted. */
  rowsZec: string | null;
  payments: { at: string; zec: string; confirmations: number; simulated: boolean }[];
  createdAt: string;
  /** Unpaid orders close then; finished ones (done, failed) delete their data then. */
  deleteAt: string;
  /** Data of a finished report is kept this many days; an unpaid order closes after this many hours. */
  keepDays: number;
  unpaidHours: number;
  paidAt: string | null;
  doneAt: string | null;
  deleted: boolean;
  /** Exactly what the AI saw (also while it writes); null before payment and once deleted. */
  payload: Record<string, unknown> | null;
  report: EsepReportT | null;
  ai: { costCents: number; simulated: boolean; fallback: boolean; attempts: number } | null;
  /** "queued": paid and waiting its turn (exchange rates still loading, or this hour's AI budget is used up);
   * "retrying": rates or AI were unavailable, the server tries again by itself; "failed": it gave up. */
  problem: "queued" | "retrying" | "failed" | null;
}

/** GET /api/esep/orders/:token; null for an unknown token. Brings the payment status up to date first. */
export function getReportOrderDTO(ctx: Ctx, token: string): ReportOrderDTO | null {
  const row = orderByToken(ctx, token);
  if (!row) return null;
  const o = syncPayment(ctx, row);
  const remaining = Math.max(0, o.price_zat - o.paid_zat);
  const paying = OPEN.includes(o.status) && remaining > 0;
  return {
    testnet: ctx.cfg.NETWORK === "testnet",
    demo: ctx.cfg.DEMO_MODE,
    number: o.id,
    status: o.status,
    price: { zat: String(o.price_zat), zec: zatToZec(o.price_zat) },
    paid: { zat: String(o.paid_zat), zec: zatToZec(o.paid_zat) },
    pay: paying ? { zat: String(remaining), zec: zatToZec(remaining), address: o.address, uri: zip321({ address: o.address, zat: remaining, memo: memoOf(o) }), memo: memoOf(o) } : null,
    period: { from: o.period_from, to: o.period_to },
    regime: o.regime as RegimeId,
    lang: o.lang as Lang,
    rows: o.row_count,
    rowsZec: o.deleted_at === null ? zatToZec(o.rows_zat) : null,
    payments: paymentsOf(ctx, o).map((p) => ({ at: iso(p.seen_at), zec: zatToZec(p.zat), confirmations: p.confirmations, simulated: p.simulated === 1 })),
    createdAt: iso(o.created_at),
    deleteAt: iso(o.delete_at),
    keepDays: REPORT_KEEP_SEC / 86400,
    unpaidHours: REPORT_UNPAID_SEC / 3600,
    paidAt: iso(o.paid_at),
    doneAt: iso(o.done_at),
    deleted: o.deleted_at !== null,
    payload: o.payload_json ? (JSON.parse(o.payload_json) as Record<string, unknown>) : null,
    report: o.report_json ? (JSON.parse(o.report_json) as EsepReportT) : null,
    ai: o.status === "done" ? { costCents: o.cost_cents, simulated: o.ai_simulated === 1, fallback: o.fallback === 1, attempts: o.attempts } : null,
    problem: o.status === "failed" ? "failed"
      : o.status !== "paid" ? null
        : o.last_error === RATES_LOADING || (!o.last_error && !reportAiBudgetLeft(ctx)) ? "queued"
          : o.last_error ? "retrying" : null,
  };
}

/** GET /api/esep/info: what the /esep page shows before an upload. */
export function reportInfo(ctx: Ctx) {
  const price = reportPriceZat(ctx.cfg);
  return {
    testnet: ctx.cfg.NETWORK === "testnet", demo: ctx.cfg.DEMO_MODE,
    price: { zat: String(price), zec: zatToZec(price) },
    maxRows: REPORT_MAX_ROWS, maxDays: REPORT_MAX_DAYS, keepDays: REPORT_KEEP_SEC / 86400, unpaidHours: REPORT_UNPAID_SEC / 3600,
    maxCsvChars: REPORT_MAX_CSV_CHARS, maxZec: REPORT_MAX_ZEC,
  };
}

/** DEMO_MODE with the in-memory watch wallet only: a simulated payment of what is left to pay (as passes). */
export function simulateReportPayment(ctx: Ctx, token: string): { txid: string } {
  if (!ctx.cfg.DEMO_MODE || !ctx.watch.simulated) throw new AppError("not_found", "Not found.");
  const row = orderByToken(ctx, token);
  if (!row) throw new AppError("not_found", "Report not found.");
  const o = syncPayment(ctx, row);
  if (!OPEN.includes(o.status)) throw new AppError("conflict", "This report is already paid or closed.");
  if (paymentsOf(ctx, o).some((p) => p.confirmations === 0)) throw new AppError("conflict", "A payment is already on its way.");
  return insertSimulatedReceipt(ctx, { wallet: "watch", addrIndex: o.addr_index, zat: Math.max(1, o.price_zat - o.paid_zat), memo: memoOf(o) });
}

// ---------------------------------------------------------------- operator view
export interface ReportsAdminDTO {
  testnet: boolean;
  price: { zat: string; zec: string };
  orders: { total: number; open: number; paid: number; done: number; failed: number; expired: number };
  /** Everything received at report addresses (≥ 1 confirmation), overpayments included. */
  revenue: { zat: string; zec: string; usdCents: number | null };
  /** Overpay spend of report runs (report_orders.cost_cents; the same calls are in ai_runs as kind "esep_report"). */
  aiSpendCents: number;
  /** revenue.usdCents − aiSpendCents; null while no payment is valued. On testnet the USD is illustrative. */
  marginUsdCents: number | null;
  aiShareOfRevenuePct: number | null;
  /** error: why a failed order failed; REPORT_NOT_RUN means its rows are gone and the payment is to be sent back. */
  recent: { number: number; status: ReportStatus; rows: number; paidZec: string; costCents: number; simulated: boolean; fallback: boolean; createdAt: string; doneAt: string | null; error: string | null }[];
}

/** GET /api/admin/esep/reports: report revenue against Overpay spend. No tokens, addresses or rows. */
export function reportsAdmin(ctx: Ctx): ReportsAdminDTO {
  const count = (where: string) => one<{ n: number }>(ctx.db, `SELECT COUNT(*) AS n FROM report_orders WHERE ${where}`)?.n ?? 0;
  const base = reportBase(ctx);
  const recs = all<{ zat: number; zec_usd_micros: number | null }>(ctx.db,
    `SELECT r.zat, r.zec_usd_micros FROM receipts r JOIN report_orders o ON o.addr_index = r.addr_index
      WHERE r.wallet = 'watch' AND r.confirmations >= 1 AND r.historical = 0 AND r.addr_index > ? AND r.addr_index <= ?`, base, base + REPORT_INDEX_SPAN);
  const zat = recs.reduce((a, r) => a + r.zat, 0);
  const valued = recs.filter((r) => r.zec_usd_micros);
  const usdCents = valued.length
    ? Math.round(valued.reduce((a, r) => a + Number((BigInt(r.zat) * BigInt(r.zec_usd_micros!) * 10_000n) / 10n ** 12n), 0)) / 10_000
    : null;
  const ai = Math.round((one<{ s: number | null }>(ctx.db, "SELECT SUM(cost_cents) AS s FROM report_orders")?.s ?? 0) * 10_000) / 10_000;
  const price = reportPriceZat(ctx.cfg);
  return {
    testnet: ctx.cfg.NETWORK === "testnet",
    price: { zat: String(price), zec: zatToZec(price) },
    orders: {
      total: count("1 = 1"), open: count("status IN ('awaiting', 'seen', 'partial')"), paid: count("status IN ('paid', 'running')"),
      done: count("status = 'done'"), failed: count("status = 'failed'"), expired: count("status = 'expired'"),
    },
    revenue: { zat: String(zat), zec: zatToZec(zat), usdCents },
    aiSpendCents: ai,
    marginUsdCents: usdCents === null ? null : Math.round((usdCents - ai) * 10_000) / 10_000,
    aiShareOfRevenuePct: usdCents ? Math.round((ai / usdCents) * 1000) / 10 : null,
    recent: all<OrderRow>(ctx.db, "SELECT * FROM report_orders ORDER BY id DESC LIMIT 20").map((o) => ({
      number: o.id, status: o.status, rows: o.row_count, paidZec: zatToZec(o.paid_zat), costCents: o.cost_cents,
      simulated: o.ai_simulated === 1, fallback: o.fallback === 1, createdAt: iso(o.created_at), doneAt: iso(o.done_at),
      error: o.status === "failed" ? o.last_error : null,
    })),
  };
}
