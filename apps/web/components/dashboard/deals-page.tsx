"use client";

// The operator's Kepil deals (flow spec §6.6, §7.2, D9, D10; job B5). Three parts:
//   DealsPage     the data shell: GET /api/admin/deals and GET /api/admin/health through useAdmin's `get` (sample mode
//                 answers from lib/fixtures/dash.ts and never calls /api/admin/*), and the decisions through
//                 useAdminApi().post.resolveDeal (POST /api/admin/deals/:id/resolve; the fixtures in the sample). The
//                 skeleton (DealsSkeleton) shows only if the list takes over 200 ms; after LOAD_ERROR_AFTER failed loads
//                 in a row the inline load error takes its place. Health failing only hides the escrow line.
//   DealsScreen   the pure screen (props in, UI out, a `now` prop for the dates): previews render it (DealsPreview).
//   DealsPreview  the screen from fixture rows, deciding locally with the server's rules (no request at all).
// Layout: the title row ("Kepil deals" and the custodial line), an attention line when the escrow wallet is short or
// down, the filter chips "Needs you" (disputed) · "Open" (not final) · "Finished" · "All" with their counts (default
// "Needs you" when it has rows, else "Open"), then one solid card of rows divided by hairlines, then the escrow line.
// A row: the kind's icon, "Kepil #{id} · {kind}", when it opened and its deliver-by time, the status chip from
// statusView() (no role, so never gold: the money is not the operator's), the price and the fee in the network's unit
// (TAZ on testnet; "No fee" once refunded, expired or cancelled: Kepil kept nothing). Under it, when they apply: the
// attention line for a late payment (lateZat > 0), the line for a side that accepted before the Telegram check
// (acceptedWithoutTelegram, which the server sends and lib/view-types.ts doesn't type yet), and on a disputed row
// "Release to seller" and "Refund buyer", each opening the resolve tray (resolve-tray.tsx) and never posting on the
// first click. Releasing and refunding rows carry an overflow menu with "Retry payout" (the admin row has no payout
// status, so a failed payout reads "Releasing" and the menu is the way out).
// A decision changes the row's chip (the chip motion, 180 ms) and puts a one-line note in place of the buttons; the
// row stays where it is until the filter changes (the list's order and membership are taken when a filter is picked
// or a list arrives, not on every change). Filter chips don't animate (a frequent action).

import { useCallback, useId, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import {
  AlertCircle,
  ArrowUpRight,
  AtSign,
  BriefcaseBusiness,
  Check,
  CircleCheck,
  FileText,
  HandCoins,
  ListFilter,
  Lock,
  Megaphone,
  MoreHorizontal,
  RotateCcw,
  Undo2,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { BOT_URL } from "@/components/content/links";
import { LoadError, LOAD_ERROR_AFTER } from "@/components/flow/load-error";
import { DealsSkeleton } from "@/components/flow/skeletons";
import { useDelayed } from "@/components/primitives/delayed";
import { EmptyState } from "@/components/primitives/empty-state";
import { useCoinUnit } from "@/components/primitives/network";
import { StatusChip } from "@/components/primitives/status-chip";
import { PageHead } from "@/components/shell/dashboard-shell";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ApiError } from "@/lib/api";
import type { DealStatus, HealthDTO } from "@/lib/dto";
import { formatZec, NBSP, zatToZec } from "@/lib/format";
import { statusView, zecToZat } from "@/lib/flow/status";
import { clockDateTime } from "@/lib/flow/time";
import { LOCALE, useT } from "@/lib/i18n";
import { dashDeals } from "@/lib/i18n/flow/dash-deals";
import type { AdminDealRow } from "@/lib/view-types";
import { cn } from "@/lib/utils";
import { ResolveTray, escrowShort, type ResolveKind, type ResolveTarget } from "./resolve-tray";
import { useAdmin, useAdminApi, type AdminApi } from "./use-admin";

// ---------- the list's rules

/** An admin row as GET /api/admin/deals sends it: the server adds acceptedWithoutTelegram (app.ts adminDeals). */
export type DealRowView = AdminDealRow & { acceptedWithoutTelegram?: boolean };

export type DealsFilter = "needs" | "open" | "finished" | "all";
export const DEALS_FILTERS: readonly DealsFilter[] = ["needs", "open", "finished", "all"];

/** packages/core FINAL_DEAL_STATUSES: nothing moves after these. */
const FINAL: ReadonlySet<DealStatus> = new Set<DealStatus>(["released", "refunded", "expired", "cancelled"]);
/** Kepil kept no fee: a refund pays back what came in less the network fee; expired and cancelled deals earned nothing. */
const NO_FEE: ReadonlySet<DealStatus> = new Set<DealStatus>(["refunded", "expired", "cancelled"]);
/** A payout is on its way: the overflow menu offers "Retry payout" (the server refuses unless it failed). */
const PAYING: ReadonlySet<DealStatus> = new Set<DealStatus>(["releasing", "refunding"]);

export function dealInFilter(filter: DealsFilter, d: Pick<AdminDealRow, "status">): boolean {
  switch (filter) {
    case "needs":
      return d.status === "disputed";
    case "open":
      return !FINAL.has(d.status);
    case "finished":
      return FINAL.has(d.status);
    case "all":
      return true;
  }
}

/** The ids a filter shows, in order: disputes first (they need you), then newest first. */
export function arrangeDeals(filter: DealsFilter, rows: readonly Pick<AdminDealRow, "id" | "status" | "createdAt">[]): number[] {
  const disputed = (d: Pick<AdminDealRow, "status">) => (d.status === "disputed" ? 1 : 0);
  return rows
    .filter((d) => dealInFilter(filter, d))
    .sort((a, b) => disputed(b) - disputed(a) || b.createdAt.localeCompare(a.createdAt) || b.id - a.id)
    .map((d) => d.id);
}

/** "Needs you" when a dispute waits, else "Open" (§6.6). */
export function defaultDealsFilter(rows: readonly Pick<AdminDealRow, "status">[]): DealsFilter {
  return rows.some((d) => d.status === "disputed") ? "needs" : "open";
}

/** lateZat as the server sends it ("0", or zatoshi digits) → is there a late payment to refund? */
function hasLate(lateZat: string): boolean {
  return /^\d+$/.test(lateZat) && /[1-9]/.test(lateZat);
}

const KIND_ICON: Record<AdminDealRow["kind"], LucideIcon> = {
  service: BriefcaseBusiness,
  tg_channel: Megaphone,
  tg_username: AtSign,
};

const EASE = [0.2, 0.8, 0.2, 1] as const;

// ---------- pieces

/** The title row: the same in the skeleton, the list and the empty states, so nothing jumps when data lands. */
function DealsHead() {
  const t = useT(dashDeals);
  return <PageHead title={t("title")} sub={<span className="block max-w-[64ch] text-pretty">{t("sub")}</span>} />;
}

/** A filter chip (the ledger's look): 44 px on touch, 36 from md; the chosen one lifts onto glass; a count after the words. */
function FilterChip({ pressed, count, onClick, children }: { pressed: boolean; count: number; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-ui font-medium whitespace-nowrap md:h-9 md:px-3.5",
        "transition-[color,background-color,border-color] duration-(--dur-ui) ease-q",
        "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-(--focus)",
        pressed ? "border-stroke-strong bg-glass-strong text-ink shadow-(--glass-rim)" : "border-stroke text-ink-2 hover:border-stroke-strong hover:text-ink",
      )}
    >
      {children}
      <span className={cn("tabular-nums", pressed ? "text-ink-2" : "text-ink-3")}>{count}</span>
    </button>
  );
}

/** One line under a row: an icon and words. `attention` is the attention look (text-1, the icon, no hue). */
function RowLine({ icon: Icon, attention = false, children }: { icon: LucideIcon; attention?: boolean; children: ReactNode }) {
  return (
    <p className={cn("flex items-start gap-2 text-small text-pretty", attention ? "text-ink" : "text-ink-2")}>
      <Icon aria-hidden className="mt-0.5 size-3.5 shrink-0" strokeWidth={attention ? 2 : 1.75} />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** The escrow wallet against the open deals (health.escrow). Short or down → an attention block above the list. */
function EscrowAlert({ escrow }: { escrow: HealthDTO["escrow"] }) {
  const t = useT(dashDeals);
  const unit = useCoinUnit();
  if (!escrow) return null;
  const text = !escrow.ok
    ? t("escrow.down")
    : escrowShort(escrow)
      ? t("escrow.short", { spendable: formatZec(escrow.spendableZec, { unit }), open: formatZec(escrow.openDealsZec, { unit }) })
      : null;
  if (!text) return null;
  return (
    <div role="status" className="flex items-start gap-2.5 rounded-control border border-stroke-strong bg-glass-strong px-4 py-3 text-small text-ink">
      <AlertCircle aria-hidden className="mt-px size-4 shrink-0" strokeWidth={2} />
      <span className="min-w-0 text-pretty">{text}</span>
    </div>
  );
}

/**
 * Under the list: does Kepil's wallet cover every open deal? A check and the two amounts when it does; red, with how
 * much is missing, when it doesn't (health.escrow: spendable against what open deals hold). Down: the plain amounts
 * (the attention block above says it isn't answering).
 */
function EscrowLine({ escrow }: { escrow: HealthDTO["escrow"] }) {
  const t = useT(dashDeals);
  const unit = useCoinUnit();
  const amounts = escrow ? { spendable: formatZec(escrow.spendableZec, { unit }), open: formatZec(escrow.openDealsZec, { unit }) } : null;
  const spendable = escrow ? zecToZat(escrow.spendableZec) : null;
  const open = escrow ? zecToZat(escrow.openDealsZec) : null;
  const state = !escrow || spendable === null || open === null ? "off" : !escrow.ok ? "down" : spendable < open ? "short" : "covers";
  const Icon = state === "covers" ? CircleCheck : state === "short" ? AlertCircle : Wallet;
  return (
    <p
      data-slot="escrow-line"
      data-state={state}
      className={cn("flex items-start gap-2 text-small tabular-nums", state === "short" ? "font-medium text-danger" : state === "covers" ? "text-ink" : "text-ink-2")}
    >
      <Icon aria-hidden className="mt-0.5 size-3.5 shrink-0" strokeWidth={state === "covers" ? 1.75 : 2} />
      <span className="min-w-0 text-pretty">
        {state === "off" || !amounts
          ? t("escrow.off")
          : state === "covers"
            ? t("escrow.covers", amounts)
            : state === "short"
              ? t("escrow.shortBy", { ...amounts, short: formatZec(zatToZec(String((open as bigint) - (spendable as bigint))), { unit }) })
              : t("escrow.line", amounts)}
      </span>
    </p>
  );
}

/** "0.41 ¢" (RU "0,41 ¢"): a deal's AI cost in US cents, two decimals at most. */
function cents(n: number, locale: string): string {
  return `${n.toLocaleString(locale, { minimumFractionDigits: n > 0 && n < 1 ? 2 : 0, maximumFractionDigits: 2 })}${NBSP}¢`;
}

function OpenBotButton({ variant = "primary" }: { variant?: "primary" | "secondary" }) {
  const t = useT(dashDeals);
  return (
    <Button asChild variant={variant}>
      <a href={BOT_URL} target="_blank" rel="noopener noreferrer">
        {t("openBot")}
        <ArrowUpRight aria-hidden />
      </a>
    </Button>
  );
}

// ---------- a row

interface DealItemProps {
  deal: DealRowView;
  now: number;
  /** The decision taken here this visit, if any. */
  decided?: ResolveKind;
  onAct: (deal: DealRowView, action: ResolveKind) => void;
}

function DealItem({ deal: d, now, decided, onAct }: DealItemProps) {
  const t = useT(dashDeals);
  const unit = useCoinUnit();
  const reduce = useReducedMotionConfig();
  const headingId = useId();
  const view = statusView("deal", { status: d.status });
  const Icon = KIND_ICON[d.kind] ?? Lock;
  const disputed = d.status === "disputed" && !decided;
  const late = hasLate(d.lateZat);
  const fee = NO_FEE.has(d.status) ? t("row.noFee") : t("row.fee", { fee: formatZec(d.feeZec, { unit }) });
  // The AI's cost of drafting this deal's terms (Overpay), beside the fee it earns: the "pays for its own AI" fact.
  const ai = d.ai && d.ai.runs > 0 && d.ai.costCents > 0 ? d.ai : null;
  const aiLine = ai
    ? NO_FEE.has(d.status)
      ? t("row.aiNoFee", { cost: cents(ai.costCents, LOCALE[t.lang]) })
      : t("row.ai", { cost: cents(ai.costCents, LOCALE[t.lang]), fee: formatZec(d.feeZec, { unit }) })
    : null;
  const lines = disputed || late || d.acceptedWithoutTelegram || decided || aiLine;

  return (
    <li aria-labelledby={headingId} data-deal={d.id} data-status={d.status} className="min-w-0 px-4 py-4 sm:px-5">
      <div className="flex min-w-0 items-start gap-3">
        <span aria-hidden className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border border-stroke bg-surface-2 text-ink-2">
          <Icon className="size-4" strokeWidth={1.75} />
        </span>
        {/* Areas. Phone: title and price, then the dates, the fee and the chip each on the full width (so a long fee
            in KK never squeezes the dates). From md: title and dates · the chip · price over fee. */}
        <div
          className={cn(
            "grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5",
            "[grid-template-areas:'title_price'_'meta_meta'_'fee_fee'_'chip_chip']",
            "md:grid-cols-[minmax(0,1fr)_12rem_8.5rem] md:[grid-template-areas:'title_chip_price'_'meta_chip_fee']",
          )}
        >
          <h2 id={headingId} className="min-w-0 text-body font-medium [overflow-wrap:anywhere] text-ink [grid-area:title]">
            {t("row.title", { id: d.id })}
            <span className="font-normal text-ink-2">
              {`${NBSP}· `}
              {t(`kinds.${d.kind}`)}
            </span>
          </h2>
          {/* One line from md; on a phone each fact takes its own line, so no dot is left hanging at a wrap. */}
          <p className="grid min-w-0 text-small text-ink-2 tabular-nums [grid-area:meta] md:flex md:flex-wrap md:gap-x-1.5">
            <span>{t("row.opened", { date: clockDateTime(d.createdAt, t.lang, now) })}</span>
            {d.deliverBy && (
              <>
                <span aria-hidden className="hidden text-ink-3 md:inline">
                  ·
                </span>
                <span>{t("row.deliverBy", { date: clockDateTime(d.deliverBy, t.lang, now) })}</span>
              </>
            )}
          </p>

          <div className="flex min-h-7 min-w-0 flex-wrap items-center gap-1 [grid-area:chip] max-md:mt-2.5 md:self-center">
            {/* "verified" reads "Received" on the sides' pages; here it means the release is approved (by the buyer, or by
                you in a dispute) and the payout comes next. */}
            <StatusChip kind="deal" status={view.key} label={d.status === "verified" ? t("row.verified") : undefined} />
            {PAYING.has(d.status) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="rounded-full" aria-label={t("row.more", { id: d.id })}>
                    <MoreHorizontal aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem onSelect={() => onAct(d, "retry_payout")}>
                    <RotateCcw aria-hidden />
                    {t("row.retry")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>

          <span className="text-amount whitespace-nowrap text-ink tabular-nums [grid-area:price] md:justify-self-end">
            <span className="sr-only">{t("row.price")}: </span>
            {formatZec(d.priceZec)}
            <span className="text-ink-2">{`${NBSP}${unit}`}</span>
          </span>
          <span className="text-small text-ink-2 tabular-nums [grid-area:fee] md:justify-self-end md:whitespace-nowrap">{fee}</span>
        </div>
      </div>

      {lines && (
        <div className="mt-3 grid min-w-0 gap-2.5 pl-11">
          {aiLine && <RowLine icon={FileText}>{aiLine}</RowLine>}
          {late && <RowLine icon={AlertCircle} attention>{t("row.late", { zec: formatZec(zatToZecSafe(d.lateZat), { unit }) })}</RowLine>}
          {d.acceptedWithoutTelegram && <RowLine icon={AlertCircle} attention>{t("row.noTelegram")}</RowLine>}
          <AnimatePresence initial={false} mode="popLayout">
            {disputed ? (
              <motion.div key="decide" className="grid gap-3" exit={{ opacity: 0, transition: { duration: 0.12 } }}>
                <RowLine icon={Lock}>{t("row.disputed")}</RowLine>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    aria-haspopup="dialog"
                    className="min-w-0 flex-1 basis-44 md:flex-none md:basis-auto"
                    onClick={() => onAct(d, "release")}
                  >
                    <HandCoins aria-hidden />
                    {t("row.release")}
                  </Button>
                  <Button
                    variant="secondary"
                    aria-haspopup="dialog"
                    className="min-w-0 flex-1 basis-44 md:flex-none md:basis-auto"
                    onClick={() => onAct(d, "refund")}
                  >
                    <Undo2 aria-hidden />
                    {t("row.refund")}
                  </Button>
                </div>
              </motion.div>
            ) : decided ? (
              <motion.div
                key={`decided-${decided}`}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reduce ? 0.15 : 0.18, ease: EASE }}
              >
                <RowLine icon={Check}>
                  {decided === "release" ? t("row.decided.release") : decided === "refund" ? t("row.decided.refund") : t("row.decided.retry")}
                </RowLine>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      )}
    </li>
  );
}

/** "40000000" → "0.4"; anything malformed reads 0 (the line is only shown for digits anyway). */
function zatToZecSafe(zat: string): string {
  if (!/^\d+$/.test(zat)) return "0";
  const digits = zat.padStart(9, "0");
  const frac = digits.slice(-8).replace(/0+$/, "");
  return digits.slice(0, -8).replace(/^0+(?=\d)/, "") + (frac ? `.${frac}` : "");
}

// ---------- the pure screen

export interface DealsScreenProps {
  /** GET /api/admin/deals, newest first (any order works: the screen sorts). */
  deals: readonly DealRowView[];
  /** GET /api/admin/health: the escrow line and the short-wallet warning; null or absent hides them. */
  health?: HealthDTO | null;
  /** The clock for the dates (a date in another year shows its year). */
  now: number;
  /** Sends a decision; resolves with the deal's admin row after it, rejects with the server's ApiError. */
  onResolve: (id: number, action: ResolveKind) => Promise<AdminDealRow>;
  /** "Reload the list" (after the server says a deal moved on). */
  onReload?: () => void;
  /** Open this tray on mount (the deals-resolve-tray preview). */
  openTray?: { dealId: number; action: ResolveKind } | null;
}

export function DealsScreen({ deals, health = null, now, onResolve, onReload, openTray = null }: DealsScreenProps) {
  const t = useT(dashDeals);
  const groupId = useId();

  // The list as this visit knows it: the loaded rows with the decisions taken here merged in.
  const [seed, setSeed] = useState(deals);
  const [rows, setRows] = useState<readonly DealRowView[]>(deals);
  const [picked, setPicked] = useState<DealsFilter | null>(null);
  const [filter, setFilter] = useState<DealsFilter>(() => defaultDealsFilter(deals));
  const [ids, setIds] = useState<number[]>(() => arrangeDeals(defaultDealsFilter(deals), deals));
  const [decided, setDecided] = useState<Record<number, ResolveKind>>({});
  const [target, setTarget] = useState<ResolveTarget | null>(() => {
    const d = openTray ? deals.find((x) => x.id === openTray.dealId) : undefined;
    return d && openTray ? { deal: d, action: openTray.action } : null;
  });

  // A new list from the server (first load, "Reload the list"): take its order again; keep a filter the reader picked.
  if (deals !== seed) {
    const f = picked ?? defaultDealsFilter(deals);
    setSeed(deals);
    setRows(deals);
    setFilter(f);
    setIds(arrangeDeals(f, deals));
  }

  const byId = useMemo(() => new Map(rows.map((d) => [d.id, d])), [rows]);
  const counts = useMemo(() => {
    const c: Record<DealsFilter, number> = { needs: 0, open: 0, finished: 0, all: 0 };
    for (const d of rows) for (const f of DEALS_FILTERS) if (dealInFilter(f, d)) c[f]++;
    return c;
  }, [rows]);

  const pick = (f: DealsFilter) => {
    setPicked(f);
    setFilter(f);
    setIds(arrangeDeals(f, rows));
  };

  const confirm = useCallback(
    async (id: number, action: ResolveKind) => {
      const next = await onResolve(id, action);
      // The row keeps its place; only its words change (the chip swaps with its own 180 ms motion).
      if (next && typeof next.status === "string") setRows((list) => list.map((d) => (d.id === id ? { ...d, ...next } : d)));
      setDecided((m) => ({ ...m, [id]: action }));
    },
    [onResolve],
  );

  const shown = ids.map((id) => byId.get(id)).filter((d): d is DealRowView => d !== undefined);
  const escrow = health ? health.escrow : undefined;

  if (rows.length === 0) {
    return (
      <>
        <DealsHead />
        <EmptyState icon={Lock} title={t("empty.none.title")} body={t("empty.none.body")} action={<OpenBotButton />} />
        {health && <EscrowLine escrow={health.escrow} />}
      </>
    );
  }

  let list: ReactNode;
  if (shown.length === 0) {
    const empty =
      filter === "needs"
        ? { icon: CircleCheck, title: t("empty.needs.title"), go: "open" as const, label: t("empty.showOpen") }
        : filter === "open"
          ? { icon: ListFilter, title: t("empty.open.title"), go: "all" as const, label: t("empty.showAll") }
          : { icon: ListFilter, title: t("empty.finished.title"), go: "all" as const, label: t("empty.showAll") };
    list = (
      <EmptyState
        icon={empty.icon}
        title={empty.title}
        action={
          <Button variant="secondary" onClick={() => pick(empty.go)}>
            {empty.label}
          </Button>
        }
      />
    );
  } else {
    list = (
      <ul data-slot="deals-list" aria-label={t(`filters.${filter}`)} className="surface min-w-0 divide-y divide-stroke overflow-clip p-0">
        {shown.map((d) => (
          <DealItem key={d.id} deal={d} now={now} decided={decided[d.id]} onAct={(deal, action) => setTarget({ deal, action })} />
        ))}
      </ul>
    );
  }

  return (
    <>
      <DealsHead />
      {escrow !== undefined && <EscrowAlert escrow={escrow} />}
      {/* One line that scrolls sideways on a phone (four chips with counts don't fit 390 px in RU or KK), wrapping from md.
          The right edge fades over 40 px so a cut chip reads as "more to scroll"; the row ends 40 px in, so the last
          chip is solid once scrolled to the end. */}
      <div
        role="group"
        aria-labelledby={groupId}
        className="-mx-4 -my-1 flex items-center gap-2 overflow-x-auto py-1 pr-10 pl-4 [scrollbar-width:none] max-md:[mask-image:linear-gradient(to_right,transparent,#000_16px,#000_calc(100%-40px),transparent)] sm:-mx-6 sm:pl-6 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden"
      >
        <span id={groupId} className="sr-only">
          {t("filters.label")}
        </span>
        {DEALS_FILTERS.map((f) => (
          <FilterChip key={f} pressed={filter === f} count={counts[f]} onClick={() => pick(f)}>
            {t(`filters.${f}`)}
          </FilterChip>
        ))}
      </div>
      <div className="grid min-w-0 gap-4">
        {list}
        {escrow !== undefined && <EscrowLine escrow={escrow} />}
      </div>
      <ResolveTray target={target} onClose={() => setTarget(null)} onConfirm={confirm} escrow={escrow} onReload={onReload} />
    </>
  );
}

// ---------- the data shell

export function DealsPage() {
  const [now] = useState(() => Date.now());
  const admin = useAdminApi();
  const deals = useAdmin(useCallback(({ get }: AdminApi) => get.deals() as Promise<DealRowView[]>, []));
  const health = useAdmin(useCallback(({ get }: AdminApi) => get.health(), []));

  // Failed loads in a row (a new ApiError each time); the inline error waits for LOAD_ERROR_AFTER of them.
  const [failures, setFailures] = useState(0);
  const [lastError, setLastError] = useState(deals.error);
  if (deals.error !== lastError) {
    setLastError(deals.error);
    setFailures((n) => (deals.error ? n + 1 : 0));
  }
  const failed = deals.error && failures >= LOAD_ERROR_AFTER ? deals.error : null;
  const skeleton = useDelayed(!deals.data && !failed);

  const resolve = useCallback((id: number, action: ResolveKind) => admin.post.resolveDeal(id, action), [admin]);

  if (!deals.data || skeleton) {
    return (
      <>
        <DealsHead />
        {failed ? (
          <LoadError error={failed} retry={deals.refresh} />
        ) : skeleton ? (
          <DealsSkeleton />
        ) : (
          <div aria-busy="true" className="min-h-[60dvh]" />
        )}
      </>
    );
  }

  // One wrapper whether or not a reload failed, so the screen (and the decisions taken in it) never remounts.
  return (
    <LoadError error={failed} retry={deals.refresh} className="gap-6">
      <div className="grid min-w-0 gap-6">
        <DealsScreen deals={deals.data} health={health.data} now={now} onResolve={resolve} onReload={deals.refresh} />
      </div>
    </LoadError>
  );
}

// ---------- previews

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The deals tab from fixture rows, for previews (/styleguide/flow/dash/deals-needs-you, deals-resolve-tray):
 *   <DealsPreview deals={f.deals} health={f.health} now={Date.parse(f.now)}
 *     openTray={f.open?.kind === "resolve" ? { dealId: f.open.dealId, action: f.open.action } : null} />
 * Decisions follow the server's rules here, with no request (packages/core/src/deals.ts resolveDispute: release →
 * verified, refund → refunding, a retry only on a payout in flight).
 */
export function DealsPreview({
  deals,
  health = null,
  now,
  openTray = null,
}: {
  deals: readonly DealRowView[];
  health?: HealthDTO | null;
  now: number;
  openTray?: { dealId: number; action: ResolveKind } | null;
}) {
  const onResolve = useCallback(
    async (id: number, action: ResolveKind): Promise<AdminDealRow> => {
      await wait(400);
      const d = deals.find((x) => x.id === id);
      if (!d) throw new ApiError("not_found", "Deal not found", 404);
      if (action === "retry_payout") {
        if (!PAYING.has(d.status)) throw new ApiError("conflict", "There is no failed payout to retry", 409);
        return { ...d };
      }
      if (d.status !== "disputed") throw new ApiError("conflict", "This deal is not disputed", 409);
      return { ...d, status: action === "release" ? "verified" : "refunding" };
    },
    [deals],
  );
  return <DealsScreen deals={deals} health={health} now={now} onResolve={onResolve} openTray={openTray} />;
}
