"use client";

// One ledger row (flow spec §6.5, R33; job B4), shared by the ledger, the overview's Latest payments and the
// legacy compact table. A full-width button, at least 56 px tall, that opens the payment's receipt:
//   [32 px circle: Ticket (pass) · Lock (Kepil fee) · Circle (other)]
//   [title, text-body: "Pass #1054 · Insider KZ" or "Kepil #5 fee" (wraps) ] [kzt "2 000 ₸", text-amount  ]
//   [time · pool · Simulated · t-addr · • Rate from 19 Dec · Seen, small ] [zec "0.0063 TAZ", text-small]
// The pool (wave 2, G11c) is on every row: "Ironwood pool", or "kept at release" for a Kepil fee (a fee is kept
// from a release and has no transaction of its own). A payment from a transparent address (G24) carries the t-addr
// mark (lib/i18n/ledger.ts table.transparent) with its tooltip (dash-ledger row.transparentHint); the hint is also the row's
// description for screen readers and a line on the receipt, so the tooltip is never the only place it lives.
// Amounts: tenge exactly (tiyn only when there are any), the coin at most 4 decimals in the network's unit (TAZ
// on testnet); the receipt shows the exact coin amount. Nothing is gold here (lists are never gold, D3).
// No motion: a row is a frequent thing; hover and the open row change the fill in 180 ms.
// Pure helpers for the list and the totals (exact sums in tiyn and zatoshi) live here too.

import { useId } from "react";
import { AlertCircle, Circle, Lock, Ticket } from "lucide-react";
import { Money } from "@/components/primitives/money";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { LedgerRowDTO } from "@/lib/dto";
import { zatToZec } from "@/lib/format";
import { almatyParts, clockDate, clockDateTime, clockTime } from "@/lib/flow/time";
import { formatKztIn } from "@/lib/flow/esep-insights";
import { useT, type Lang, type TFunction } from "@/lib/i18n";
import { dashLedger } from "@/lib/i18n/flow/dash-ledger";
import { ledger as ledgerWords } from "@/lib/i18n/ledger";
import { cn } from "@/lib/utils";

/**
 * A ledger row as the server sends it: LedgerRowDTO plus `pool` (G11c) and `transparentFunded` (G24), see
 * packages/core/src/ledger.ts LedgerRow. Optional so older servers and the mocks still type-check.
 */
export type LedgerRowView = LedgerRowDTO & { pool?: string | null; transparentFunded?: boolean | null };

type LedgerT = TFunction<(typeof dashLedger)["en"]>;

// ---------- pure helpers

/** A stable key for a row: the time, the source and its number. */
export function ledgerRowKey(r: LedgerRowDTO): string {
  return `${r.at}|${r.source}|${r.passNumber ?? r.dealId ?? ""}`;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** "2026-12-19T20:15:00Z" → "2026-12-20": the day in Almaty (UTC+5). */
export function almatyDay(at: string | number): string {
  const { y, mo, d } = almatyParts(at);
  return `${y}-${pad2(mo)}-${pad2(d)}`;
}

/** Newest first (the API sends oldest first). Stable for equal times. */
export function newestFirst<T extends Pick<LedgerRowDTO, "at">>(rows: readonly T[]): T[] {
  return rows
    .map((r, i) => ({ r, i, t: Date.parse(r.at) }))
    .sort((a, b) => b.t - a.t || b.i - a.i)
    .map((x) => x.r);
}

/** "2000.00" → 200000 tiyn; anything else 0. Exact (no floats). */
export function kztToTiyn(kzt: string): bigint {
  const m = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(kzt.trim());
  if (!m) return BigInt(0);
  const v = BigInt(m[2]) * BigInt(100) + BigInt((m[3] ?? "").padEnd(2, "0") || "0");
  return m[1] ? -v : v;
}

/** "0.00636576" → 636576 zatoshi; anything else 0. Exact (no floats). */
export function zecToZat(zec: string): bigint {
  const m = /^(\d+)(?:\.(\d{1,8}))?$/.exec(zec.trim());
  if (!m) return BigInt(0);
  return BigInt(m[1]) * BigInt(100_000_000) + BigInt((m[2] ?? "").padEnd(8, "0") || "0");
}

/** 3249938 tiyn → "32499.38" */
export function tiynToKzt(tiyn: bigint): string {
  const neg = tiyn < BigInt(0);
  const a = neg ? -tiyn : tiyn;
  return `${neg ? "-" : ""}${a / BigInt(100)}.${pad2(Number(a % BigInt(100)))}`;
}

/** Exact sums of a list: count, tenge (as the server's "12345.67") and the coin (as "0.01234567"). */
export function ledgerSums(rows: readonly Pick<LedgerRowDTO, "kzt" | "zec">[]): { count: number; kzt: string; zec: string } {
  let tiyn = BigInt(0);
  let zat = BigInt(0);
  for (const r of rows) {
    tiyn += kztToTiyn(r.kzt);
    zat += zecToZat(r.zec);
  }
  return { count: rows.length, kzt: tiynToKzt(tiyn), zec: zatToZec(String(zat)) };
}

/** True when a tenge string has tiyn ("3141.81"); "2000.00" has none. */
export function hasTiyn(kzt: string): boolean {
  return kztToTiyn(kzt) % BigInt(100) !== BigInt(0);
}

/** Tenge as the ledger shows it: exact, so tiyn only when there are any ("3 141,81 ₸", EN "3 141.81 ₸", "2 000 ₸"). */
export function ledgerKzt(kzt: string, lang: Lang): string {
  return formatKztIn(lang, kzt, { tiyn: hasTiyn(kzt) });
}

/** "9" + 1 → "10" on a string of digits (no floats, any length). */
function increment(d: string): string {
  const out = d.split("");
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i] !== "9") {
      out[i] = String(Number(out[i]) + 1);
      return out.join("");
    }
    out[i] = "0";
  }
  return `1${out.join("")}`;
}

/**
 * At most 4 decimals for an inline amount (§1.2), rounded half up on the decimal string. An amount that would
 * round to 0 keeps its exact digits (a 0.00003 payment never reads "0").
 */
export function zec4(zec: string): string {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(zec.trim());
  if (!m) return zec;
  const frac = (m[2] ?? "").slice(0, 8).padEnd(8, "0");
  let digits = m[1] + frac.slice(0, 4);
  if (frac[4] >= "5") digits = increment(digits);
  const int = digits.slice(0, -4).replace(/^0+(?=\d)/, "") || "0";
  const out = `${int}.${digits.slice(-4)}`.replace(/\.?0+$/, "");
  return out === "0" && /[1-9]/.test(frac) ? zec.trim() : out;
}

/** "ironwood" → "Ironwood" (a pool's name, as zecd reports it, capitalised). */
export function poolName(pool: string): string {
  return pool.charAt(0).toUpperCase() + pool.slice(1);
}

/** "Pass #1054 · Insider KZ", "Kepil #5 fee", or the plan (or "Other income") for anything else. */
export function ledgerRowTitle(t: LedgerT, r: LedgerRowDTO): string {
  if (r.source === "deal_fee") return t("row.fee", { id: r.dealId ?? "?" });
  if (r.source === "pass" && r.passNumber !== null) {
    return r.plan ? t("row.pass", { n: r.passNumber, plan: r.plan }) : t("row.passNoPlan", { n: r.passNumber });
  }
  return r.plan ?? t("row.other");
}

/** "Today" / "Yesterday" / "18 Dec" (with the year when it isn't this year), for a day header or a row. */
export function dayWord(t: LedgerT, day: string, now: number): string {
  const today = almatyDay(now);
  if (day === today) return t("day.today");
  if (day === almatyDay(Date.parse(`${today}T12:00:00+05:00`) - 86_400_000)) return t("day.yesterday");
  return clockDate(`${day}T12:00:00+05:00`, t.lang, now);
}

// ---------- the row

const ICON = { pass: Ticket, deal_fee: Lock, other: Circle } as const;

export interface LedgerRowProps {
  row: LedgerRowView;
  /** The clock for "Today" / "Yesterday" (previews pass a frozen one). */
  now: number;
  /** Open this payment's receipt. */
  onOpen: (row: LedgerRowView) => void;
  /** This row's receipt is open. */
  active?: boolean;
  /** Show the day with the time ("Yesterday, 16:31"): lists that aren't grouped by day. */
  withDay?: boolean;
  className?: string;
}

/** One payment: a full-width button that opens its receipt. */
export function LedgerRow({ row: r, now, onOpen, active = false, withDay = false, className }: LedgerRowProps) {
  const t = useT(dashLedger);
  const tl = useT(ledgerWords);
  const hintId = useId();
  const Icon = ICON[r.source] ?? Circle;
  const day = almatyDay(r.at);
  const when = withDay ? (day === almatyDay(now) || day === almatyDay(now - 86_400_000) ? `${dayWord(t, day, now)}, ${clockTime(r.at)}` : clockDateTime(r.at, t.lang, now)) : clockTime(r.at);
  const stale = r.rate.stale;

  return (
    <button
      type="button"
      data-row-key={ledgerRowKey(r)}
      data-active={active ? "" : undefined}
      aria-haspopup="dialog"
      aria-describedby={r.transparentFunded ? hintId : undefined}
      onClick={() => onOpen(r)}
      className={cn(
        "flex min-h-14 w-full min-w-0 items-center gap-3 px-4 py-2 text-left sm:px-5",
        "transition-colors duration-(--dur-ui) ease-q hover:bg-surface-2 data-active:bg-surface-2",
        "outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--focus) focus-visible:outline-solid",
        className,
      )}
    >
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full border border-stroke bg-surface-2 text-ink-2">
        <Icon className="size-4" strokeWidth={1.75} />
      </span>

      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="text-body font-medium [overflow-wrap:anywhere] text-ink">{ledgerRowTitle(t, r).replace(/ · /g, "\u00a0· ")}</span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-small text-ink-2">
          <span className="tabular-nums">{when}</span>
          <span aria-hidden className="text-ink-3">·</span>
          {r.pool ? (
            <span>{t("row.pool", { pool: poolName(r.pool) })}</span>
          ) : (
            <span title={r.source === "deal_fee" ? t("row.noPoolHint") : undefined}>{t(r.source === "deal_fee" ? "row.feeKept" : "row.noPool")}</span>
          )}
          {r.simulated && (
            <span className="inline-flex h-5 items-center rounded-full border border-stroke-strong px-2 text-label leading-none text-ink-2">
              {t("row.simulated")}
            </span>
          )}
          {r.transparentFunded && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  data-slot="t-addr"
                  className="inline-flex h-5 items-center gap-1 rounded-full border border-ink/30 bg-glass-strong px-1.5 text-label leading-none text-ink [&>svg]:size-3"
                >
                  <AlertCircle aria-hidden />
                  {tl("table.transparent")}
                </span>
              </TooltipTrigger>
              <TooltipContent className="max-w-72">{t("row.transparentHint")}</TooltipContent>
            </Tooltip>
          )}
          {stale && (
            <span className="inline-flex items-center gap-1.5 text-ink-3">
              <span aria-hidden className="size-1 rounded-full bg-current" />
              {t("row.rateFrom", { date: clockDate(`${r.rate.date}T12:00:00+05:00`, t.lang, now) })}
            </span>
          )}
          {r.confirmations === 0 && <span className="text-ink">{t("row.seen")}</span>}
        </span>
        {r.transparentFunded && (
          <span id={hintId} className="sr-only">
            {t("row.transparentHint")}
          </span>
        )}
      </span>

      <span className="grid shrink-0 justify-items-end gap-0.5 text-right">
        <span className="text-amount whitespace-nowrap text-ink tabular-nums">{ledgerKzt(r.kzt, t.lang)}</span>
        <Money zec={zec4(r.zec)} size="sm" className="text-ink-2" />
      </span>
    </button>
  );
}
