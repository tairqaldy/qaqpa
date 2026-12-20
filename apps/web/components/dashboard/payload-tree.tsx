"use client";

// PayloadTree, "What Esep sees" (flow spec §6.7, R30; job E1): the exact payload of GET /api/admin/esep/payload,
// read as a tree, never as raw JSON. A solid card (radius 20):
//   What Esep sees (text-h3) and one line on what the AI gets
//   Period · Network · Valuation · Regime (label, rate %, the monthly limit when the regime has one)
//   ▸ Totals     income ₸, income in TAZ/ZEC, tax ₸, pass payments, new passes, renewals, active members now,
//                other income ₸, Kepil fees ₸ (when sent), flags as chips              open
//   ▸ By plan    plan (its price under it) · payments · income ₸                          open
//   ▸ By week    the week's days inside the period ("1 Nov", "2–8 Nov" … "30 Nov") · income ₸   open
//   ▸ Payments   {n} rows; expands to date · source · ₸ over {coin} (· renewal, if the server sends it)   closed
//   Never sent to the AI: Addresses · Transaction IDs · Memos · Telegram IDs · Pass numbers (chips; the words are
//   privacy.parties.ai.never.* through whoSeesCopy, so they always match the privacy page)
// Branches are disclosure buttons (aria-expanded, aria-controls, 44 px). Expanding: the chevron turns 90° in
// 180 ms and the branch opens to its height in 320 ms; reduced motion (the OS setting or ?rm=1): opacity only.
// On a phone the tree sits last on the page, so with `collapse="mobile"` (the default) it starts closed below
// 1024 px behind a Show button; the lead and the "Never sent" chips stay visible. While a new month, regime or
// language loads (`pending`), the tree dims after 200 ms and says "Updating…".
//
// The server's payload is wider than lib/view-types.ts EsepPayload (read only for this job); the tree reads it
// tolerantly (see lib/fixtures/esep.ts): regime.monthly_limit_kzt may be null, computed.deal_fees_kzt is sent,
// by_plan.price_kzt is null for Kepil fees and other income, payments[] has no `renewal` and is left out past 200
// rows, and the names "Kepil fees", "Other income", "deal_fee" and "other" arrive in English: they are shown in
// the reader's language. Plan titles are the creator's own and stay as they are.
//
// Use (job E3): <PayloadTree payload={payload} pending={reloading} />
// The words live in lib/i18n/flow/esep-input.ts (EN, RU, KK complete).

import { useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { AlertCircle, ChevronRight, EyeOff } from "lucide-react";
import { useDelayed } from "@/components/primitives/delayed";
import { Money } from "@/components/primitives/money";
import { useCoinUnit } from "@/components/primitives/network";
import { Button } from "@/components/ui/button";
import { formatKztIn, weekInPeriod } from "@/lib/flow/esep-insights";
import { LOCALE, makeT, plural, useLang, useT, type Lang, type Path } from "@/lib/i18n";
import { esepInput } from "@/lib/i18n/flow/esep-input";
import { states } from "@/lib/i18n/flow/states";
import { whoSeesCopy, type WhoSeesCopy } from "@/lib/i18n/flow/trays";
import { cn } from "@/lib/utils";
import type { EsepPayload } from "@/lib/view-types";
import { esepDayRange } from "./esep-insights";

// ---------- the payload as the server sends it (wider than EsepPayload)

interface TreeRow {
  date: string;
  plan: string | null;
  zec: string;
  kzt: number;
  renewal?: boolean;
}

interface TreePayload {
  period: EsepPayload["period"];
  network: EsepPayload["network"];
  regime: { id: EsepPayload["regime"]["id"]; rate: number; monthly_limit_kzt?: number | null; label?: string };
  computed: EsepPayload["computed"] & { deal_fees_kzt?: number };
  by_plan: { plan: string; price_kzt: number | null; payments: number; income_kzt: number }[];
  by_week: { week: string; income_kzt: number }[];
  payments?: TreeRow[];
}

/** The AI's "never" list on the privacy page, in its order (privacy.parties.ai.never). */
export const ESEP_NEVER_KEYS = ["address", "txid", "memo", "tg", "pass"] as const;

/** The server's flags with words of their own; any other flag shows its code. */
const KNOWN_FLAGS = ["stale_rate", "testnet_valuation", "self_employed_limit_exceeded", "ip910_limit_exceeded"] as const;
type KnownFlag = (typeof KNOWN_FLAGS)[number];
const isKnownFlag = (f: string): f is KnownFlag => (KNOWN_FLAGS as readonly string[]).includes(f);
/** Flags that ask the creator to look again: the attention look (AlertCircle, no hue). */
const ATTENTION_FLAGS: readonly string[] = ["self_employed_limit_exceeded", "ip910_limit_exceeded"];

// ---------- dates (the payload's dates are Almaty calendar days, "2026-11-18")

function shortMonth(lang: Lang, month: number): string {
  return makeT(states, lang)("clock.months").split(" ")[month - 1];
}

const ymd = (s: string) => s.split("-").map(Number) as [number, number, number];

/** "18 Nov" (RU "18 нояб.", KK "18 қар."). */
export function esepDay(date: string, lang: Lang): string {
  const [, m, d] = ymd(date);
  return `${d}\u00A0${shortMonth(lang, m)}`;
}

/** "1–30 Nov 2026", "16 Nov – 5 Dec 2026", "28 Dec 2026 – 3 Jan 2027". */
export function esepPeriod(from: string, to: string, lang: Lang): string {
  const [y1, m1, d1] = ymd(from);
  const [y2, m2, d2] = ymd(to);
  if (y1 === y2 && m1 === m2) return d1 === d2 ? `${d1}\u00A0${shortMonth(lang, m1)} ${y1}` : `${d1}–${d2}\u00A0${shortMonth(lang, m1)} ${y1}`;
  if (y1 === y2) return `${d1}\u00A0${shortMonth(lang, m1)} – ${d2}\u00A0${shortMonth(lang, m2)} ${y2}`;
  return `${d1}\u00A0${shortMonth(lang, m1)} ${y1} – ${d2}\u00A0${shortMonth(lang, m2)} ${y2}`;
}

/** Tenge as sent: whole tenge stay whole ("2 000 ₸"), tiyn show when there are any ("86,32 ₸", EN "86.32 ₸"). */
const kztOf = (lang: Lang, v: number | null | undefined) => formatKztIn(lang, v, { tiyn: typeof v === "number" && !Number.isInteger(v) });

/** 0.04 → "4", 0.035 → "3,5" (in the reader's number style). */
function percent(rate: number, lang: Lang): string {
  return new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 2 }).format(rate * 100);
}

// ---------- the phone/desktop split for collapse="mobile"

const LG = "(min-width: 1024px)";
function subscribeLg(onChange: () => void) {
  const m = window.matchMedia(LG);
  m.addEventListener("change", onChange);
  return () => m.removeEventListener("change", onChange);
}
/** true from 1024 px, false below, null on the server and while hydrating. */
function useDesktop(): boolean | null {
  return useSyncExternalStore<boolean | null>(subscribeLg, () => window.matchMedia(LG).matches, () => null);
}

// ---------- motion

const EASE = [0.2, 0.8, 0.2, 1] as const;

/** A branch or the whole tree opening: height 320 ms; reduced motion: opacity 150 ms. */
function Reveal({ id, open, children, className }: { id: string; open: boolean; children: ReactNode; className?: string }) {
  const reduced = useReducedMotionConfig() ?? false;
  const t = reduced ? { duration: 0.15, ease: "linear" as const } : { duration: 0.32, ease: EASE };
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="reveal"
          id={id}
          className={className}
          initial={reduced ? { opacity: 0 } : { height: 0, opacity: 0, overflow: "hidden" }}
          animate={reduced ? { opacity: 1, transition: t } : { height: "auto", opacity: 1, transition: t, transitionEnd: { overflow: "visible" } }}
          exit={reduced ? { opacity: 0, transition: t } : { height: 0, opacity: 0, overflow: "hidden", transition: t }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <ChevronRight
      aria-hidden
      className={cn(
        "size-4 shrink-0 text-ink-3 transition-transform duration-(--dur-ui) ease-q motion-reduce:transition-none [[data-rm]_&]:transition-none",
        open && "rotate-90",
      )}
    />
  );
}

// ---------- parts

/** One branch of the tree: a disclosure row, then its leaves under a guide line. */
function Branch({
  name,
  title,
  count,
  defaultOpen,
  disabled = false,
  children,
}: {
  name: string;
  title: string;
  count?: string;
  defaultOpen: boolean;
  /** Nothing to show: the row reads as a leaf, no chevron to press. */
  disabled?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  const isOpen = open && !disabled;
  return (
    <li data-branch={name} className="grid">
      <button
        type="button"
        aria-expanded={disabled ? undefined : isOpen}
        aria-controls={disabled ? undefined : id}
        aria-disabled={disabled || undefined}
        onClick={() => !disabled && setOpen((o) => !o)}
        className={cn(
          "-mx-2 flex min-h-11 items-center gap-2 rounded-chip px-2 text-left transition-colors duration-(--dur-ui) ease-q",
          disabled ? "cursor-default" : "hover:bg-glass",
        )}
      >
        {disabled ? <span aria-hidden className="size-4 shrink-0" /> : <Chevron open={isOpen} />}
        <span className={cn("text-body font-medium", disabled ? "text-ink-2" : "text-ink")}>{title}</span>
        {count && <span className="ml-auto pl-3 text-small text-ink-2 tabular-nums">{count}</span>}
      </button>
      <Reveal id={id} open={isOpen}>
        <div className="mb-2 ml-1.5 border-l border-stroke pl-3 sm:ml-2 sm:pl-4">{children}</div>
      </Reveal>
    </li>
  );
}

/** A leaf with a value at the right (totals). */
function Leaf({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-h-8 items-baseline justify-between gap-4 py-1", className)}>
      <dt className="min-w-0 text-small text-ink-2">{label}</dt>
      <dd className="text-right text-body text-ink tabular-nums">{children}</dd>
    </div>
  );
}

const TH = "pb-1 text-label font-medium";

// ---------- the card

export interface PayloadTreeProps {
  payload: EsepPayload;
  /** A new payload is loading for changed controls: the tree dims after 200 ms and says "Updating…". */
  pending?: boolean;
  /** "mobile" (default): closed below 1024 px behind a Show button. "never": always open. */
  collapse?: "mobile" | "never";
  /** The title's level; it always looks text-h3. */
  headingLevel?: 2 | 3;
  className?: string;
}

export function PayloadTree({ payload, pending = false, collapse = "mobile", headingLevel = 2, className }: PayloadTreeProps) {
  const t = useT(esepInput);
  const { lang } = useLang();
  const kzt = (v: number | null | undefined) => kztOf(lang, v);
  const unit = useCoinUnit();
  const id = useId();
  const ids = { title: `${id}-title`, body: `${id}-body`, never: `${id}-never` };
  const dim = useDelayed(pending);

  const desktop = useDesktop();
  const [userOpen, setUserOpen] = useState(false);
  const mobileOnly = collapse === "mobile";
  const expanded = !mobileOnly || desktop === true || userOpen;

  const w = payload as unknown as TreePayload;
  const c = w.computed;
  const rows = w.payments;
  const count = (key: "rows" | "plans" | "weeks", n: number) =>
    plural(lang, n, {
      one: t(`tree.count.${key}.one`, { n }),
      few: t(`tree.count.${key}.few`, { n }),
      many: t(`tree.count.${key}.many`, { n }),
      other: t(`tree.count.${key}.other`, { n }),
    });

  const planName = (plan: string, price: number | null) =>
    price === null && plan === "Kepil fees"
      ? t("tree.names.kepilFees")
      : price === null && plan === "Other income"
        ? t("tree.names.other")
        : plan;
  const rowSource = (plan: string | null) =>
    plan === "deal_fee" ? t("tree.names.kepilFee") : plan === "other" ? t("tree.names.other") : plan === null ? t("tree.names.pass") : plan;

  const regimeLabel = t(`controls.regimes.${w.regime.id}`);
  const regimeLine = [
    w.regime.rate > 0 ? t("tree.rate", { rate: percent(w.regime.rate, lang) }) : t("tree.noRate"),
    typeof w.regime.monthly_limit_kzt === "number" ? t("tree.limit", { limit: kzt(w.regime.monthly_limit_kzt) }) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const Heading = headingLevel === 3 ? "h3" : "h2";

  const tree = (
    <div className="grid gap-3 pt-1">
      {/* Period · Network · Valuation · Regime */}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5" data-tree="context">
        <dt className="text-small text-ink-2">{t("tree.period")}</dt>
        <dd className="grid text-body text-ink tabular-nums">
          <span>{esepPeriod(w.period.from, w.period.to, lang)}</span>
          <span className="text-small text-ink-2">{w.period.timezone === "Asia/Almaty" ? t("tree.almaty") : w.period.timezone}</span>
        </dd>
        <dt className="text-small text-ink-2">{t("tree.network")}</dt>
        <dd className="text-body text-ink">{t(`tree.networks.${w.network}`)}</dd>
        <dt className="text-small text-ink-2">{t("tree.valuation")}</dt>
        <dd className="text-small text-ink">{t("tree.valuationText")}</dd>
        <dt className="text-small text-ink-2">{t("tree.regime")}</dt>
        <dd className="grid text-body text-ink">
          <span>{regimeLabel}</span>
          <span className="text-small text-ink-2 tabular-nums">{regimeLine}</span>
        </dd>
      </dl>

      <ul className="grid border-t border-stroke pt-2" data-tree="branches">
        <Branch name="totals" title={t("tree.totals.title")} defaultOpen>
          <dl className="grid">
            <Leaf label={t("tree.totals.income")}>{kzt(c.income_kzt)}</Leaf>
            <Leaf label={t("tree.totals.incomeCoin", { unit })}>
              <Money zec={c.income_zec} size="inherit" />
            </Leaf>
            <Leaf label={t("tree.totals.tax")}>{kzt(c.tax_kzt)}</Leaf>
            <Leaf label={t("tree.totals.payments")}>{c.payments}</Leaf>
            <Leaf label={t("tree.totals.newPasses")}>{c.new_passes}</Leaf>
            <Leaf label={t("tree.totals.renewals")}>{c.renewals}</Leaf>
            <Leaf label={t("tree.totals.active")}>{c.active_members_end}</Leaf>
            <Leaf label={t("tree.totals.other")}>{kzt(c.other_income_kzt)}</Leaf>
            {typeof c.deal_fees_kzt === "number" && <Leaf label={t("tree.totals.fees")}>{kzt(c.deal_fees_kzt)}</Leaf>}
            <div className="grid gap-2 py-1.5">
              <dt className="text-small text-ink-2">{t("tree.totals.flags")}</dt>
              <dd>
                {c.flags.length === 0 ? (
                  <span className="text-body text-ink">{t("tree.totals.noFlags")}</span>
                ) : (
                  <ul className="flex flex-wrap gap-2" data-tree="flags">
                    {c.flags.map((f) => {
                      const attention = ATTENTION_FLAGS.includes(f);
                      return (
                        <li
                          key={f}
                          data-flag={f}
                          className={cn(
                            "inline-flex min-h-7 items-center gap-1.5 rounded-[14px] border px-2.5 py-1 text-label leading-tight",
                            attention ? "border-ink/30 bg-glass-strong text-ink" : "border-stroke-strong text-ink-2",
                          )}
                        >
                          {attention && <AlertCircle aria-hidden className="size-3.5 shrink-0" />}
                          {isKnownFlag(f) ? t(`tree.flags.${f}`) : f}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </dd>
            </div>
          </dl>
        </Branch>

        <Branch
          name="plans"
          title={t("tree.byPlan.title")}
          count={count("plans", w.by_plan.length)}
          defaultOpen
          disabled={w.by_plan.length === 0}
        >
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="text-ink-3">
                <th scope="col" className={TH}>
                  {t("tree.byPlan.plan")}
                </th>
                <th scope="col" className={cn(TH, "pl-3 text-right")}>
                  {t("tree.byPlan.payments")}
                </th>
                <th scope="col" className={cn(TH, "pl-3 text-right")}>
                  {t("tree.byPlan.income")}
                </th>
              </tr>
            </thead>
            <tbody>
              {w.by_plan.map((b) => (
                <tr key={b.plan} className="border-t border-stroke align-baseline">
                  <th scope="row" className="py-2 font-normal">
                    <span className="block text-body text-ink">{planName(b.plan, b.price_kzt)}</span>
                    {b.price_kzt !== null && (
                      <span className="block text-small text-ink-2 tabular-nums">{t("tree.byPlan.each", { price: kzt(b.price_kzt) })}</span>
                    )}
                  </th>
                  <td className="py-2 pl-3 text-right text-body text-ink tabular-nums">{b.payments}</td>
                  <td className="py-2 pl-3 text-right text-body whitespace-nowrap text-ink tabular-nums">{kzt(b.income_kzt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Branch>

        <Branch
          name="weeks"
          title={t("tree.byWeek.title")}
          count={count("weeks", w.by_week.length)}
          defaultOpen
          disabled={w.by_week.length === 0}
        >
          <table className="w-full border-collapse text-left">
            <thead className="sr-only">
              <tr>
                <th scope="col">{t("tree.byWeek.week")}</th>
                <th scope="col">{t("tree.byWeek.income")}</th>
              </tr>
            </thead>
            <tbody>
              {w.by_week.map((b, i) => {
                // by_week counts only the period's payments, so a week that starts in the month before (or ends in
                // the next) is cut to the period, as the print page and the best-week insight cut it
                const days = weekInPeriod(b.week, w.period);
                return (
                  <tr key={b.week} className={cn("align-baseline", i > 0 && "border-t border-stroke")}>
                    <th scope="row" className="py-2 text-body font-normal text-ink-2 tabular-nums">
                      {esepDayRange(days.from, days.to, lang)}
                    </th>
                    <td className="py-2 pl-3 text-right text-body whitespace-nowrap text-ink tabular-nums">{kzt(b.income_kzt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Branch>

        <Branch
          name="payments"
          title={t("tree.rows.title")}
          count={rows ? count("rows", rows.length) : undefined}
          defaultOpen={false}
          disabled={rows !== undefined && rows.length === 0}
        >
          {rows ? (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="text-ink-3">
                  <th scope="col" className={TH}>
                    {t("tree.rows.plan")} · {t("tree.rows.date")}
                  </th>
                  <th scope="col" className={cn(TH, "pl-3 text-right")}>
                    {t("tree.rows.amount")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.date}-${i}`} className="border-t border-stroke align-baseline">
                    <th scope="row" className="py-2 font-normal">
                      <span className="block text-body text-ink">{rowSource(r.plan)}</span>
                      <span className="block text-small text-ink-2 tabular-nums">
                        {esepDay(r.date, lang)}
                        {r.renewal === true && ` · ${t("tree.rows.renewal")}`}
                      </span>
                    </th>
                    <td className="py-2 pl-3 text-right">
                      <span className="block text-body whitespace-nowrap text-ink tabular-nums">{kzt(r.kzt)}</span>
                      <Money zec={r.zec} size="sm" className="block" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="py-2 text-small text-ink-2">{t("tree.rows.capped")}</p>
          )}
        </Branch>
      </ul>
    </div>
  );

  return (
    <section
      data-slot="payload-tree"
      aria-labelledby={ids.title}
      aria-busy={pending || undefined}
      className={cn("surface grid min-w-0 gap-4 p-5 sm:p-6", className)}
    >
      <div className="grid gap-1.5">
        <div className="flex items-center justify-between gap-3">
          <Heading id={ids.title} className="text-h3 text-ink">
            {t("tree.title")}
          </Heading>
          <span className="flex items-center gap-2">
            <span aria-live="polite" className={cn("text-small text-ink-3 transition-opacity duration-(--dur-ui)", dim ? "opacity-100" : "opacity-0")}>
              {dim ? t("tree.updating") : ""}
            </span>
            {mobileOnly && (
              <Button
                type="button"
                variant="ghost"
                className="-mr-2 gap-1.5 px-3 lg:hidden"
                aria-expanded={expanded}
                aria-controls={ids.body}
                aria-label={t("tree.toggle")}
                onClick={() => setUserOpen((o) => !o)}
              >
                {expanded ? t("tree.hide") : t("tree.show")}
                <Chevron open={expanded} />
              </Button>
            )}
          </span>
        </div>
        <p className="text-small text-ink-2">{t("tree.lead")}</p>
      </div>

      <div className={cn("min-w-0 transition-opacity duration-(--dur-ui) ease-q empty:hidden", dim && "opacity-60")}>
        {mobileOnly && desktop === null ? (
          // before hydration: open from 1024 px, closed below, by CSS alone (no flash either way)
          <div id={ids.body} className="max-lg:hidden">
            {tree}
          </div>
        ) : (
          <Reveal id={ids.body} open={expanded}>
            {tree}
          </Reveal>
        )}
      </div>

      <NeverSent id={ids.never} className="border-t border-stroke pt-4" />
    </section>
  );
}

/**
 * "Never sent to the AI:" and its chips (privacy.parties.ai.never.*, the privacy page's words). Under the tree, and in
 * the Esep page's report area before the first draft.
 */
export function NeverSent({ id, className }: { id?: string; className?: string }) {
  const t = useT(esepInput);
  const p = useT(whoSeesCopy);
  const own = useId();
  const labelId = id ?? `${own}-never`;
  return (
    <div className={cn("grid gap-2.5", className)} data-tree="never">
      <p id={labelId} className="flex items-center gap-2 text-small text-ink-2">
        <EyeOff aria-hidden className="size-3.5 shrink-0" />
        {t("tree.never")}
      </p>
      <ul aria-labelledby={labelId} className="flex flex-wrap gap-2">
        {ESEP_NEVER_KEYS.map((k) => (
          <li key={k} data-never={k} className="inline-flex h-7 items-center rounded-full border border-stroke-strong px-2.5 text-label text-ink-2">
            {p(`parties.ai.never.${k}` as Path<WhoSeesCopy>)}
          </li>
        ))}
      </ul>
    </div>
  );
}
