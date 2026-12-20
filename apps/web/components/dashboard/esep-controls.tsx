"use client";

// EsepControls (flow spec §6.7, R30; job E1): the Esep page's settings card, on the left above "What Esep sees"
// (≥ 1024) or first in the column (mobile: controls → button → report → what Esep sees).
//   a solid card (radius 20, padding 20 / 24 from 640 px):
//   Month            a select of the last 12 months in Almaty, newest first: `from` = the 1st, `to` = the last day,
//                    or today for the current month ("December 2026 · to 20 Dec").
//   Tax regime       a vertical segmented control (the labels are long), labels = tax-kz.ts REGIMES[id].label in the
//                    UI language; one line under it about the chosen regime. Default `simplified`.
//   Report language  English · Русский · Қазақша (each name in its own language); default the UI language.
//   Draft with Esep  primary, full width, FileText 18 (no Sparkle). Disabled while the first payload loads, and
//                    with the line "No income in this month, so there's nothing to draft." when the period has no
//                    payment and no income (computed.payments counts pass payments only, so a month of Kepil fees
//                    alone still has something to draft). While drafting: the button's spinner.
// No motion of its own: the controls are frequent, the step loader and the report carry the moment.
//
// Use (job E3, the Esep page):
//   const [params, setParams] = useEsepParams();           // the current month, simplified, the UI language
//   <EsepControls params={params} onChange={setParams} payload={payload} drafting={running} onDraft={draft} />
// The words live in lib/i18n/flow/esep-input.ts (EN, RU, KK complete).

import { useCallback, useId, useMemo, useState } from "react";
import { FileText } from "lucide-react";
import { useNow } from "@/components/preview/preview-frame";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { EsepParams } from "@/lib/esep";
import { almatyParts } from "@/lib/flow/time";
import { formatKzt } from "@/lib/format";
import { LANG_NAME, makeT, useLang, useT, type Lang } from "@/lib/i18n";
import { esepInput } from "@/lib/i18n/flow/esep-input";
import { states } from "@/lib/i18n/flow/states";
import { cn } from "@/lib/utils";
import type { EsepLang, EsepPayload, EsepRegimeId } from "@/lib/view-types";

/** In the order the control lists them (tax-kz.ts REGIMES). */
export const ESEP_REGIME_IDS: readonly EsepRegimeId[] = ["self_employed", "simplified", "general"];
/** The report languages, in the order the control lists them. */
export const ESEP_LANGS: readonly EsepLang[] = ["en", "ru", "kk"];
/** §6.7: the regime the page opens with. */
export const DEFAULT_ESEP_REGIME: EsepRegimeId = "simplified";
/** 300 MRP 2026 (4 325 ₸): tax-kz.ts REGIMES.self_employed.monthlyLimitTiyn, in tenge. */
export const SELF_EMPLOYED_LIMIT_KZT = 1_297_500;
/** §6.7: the month select covers this many months. */
export const ESEP_MONTHS = 12;

const pad2 = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export interface EsepMonth {
  /** "2026-11" */
  id: string;
  /** "2026-11-01" */
  from: string;
  /** "2026-11-30", or today for the current month. */
  to: string;
  current: boolean;
}

/** The last `count` months in Almaty, newest first; the current month runs to today. Pure. */
export function esepMonths(now: number, count: number = ESEP_MONTHS): EsepMonth[] {
  const { y, mo, d } = almatyParts(now);
  const out: EsepMonth[] = [];
  for (let i = 0; i < count; i++) {
    const index = y * 12 + (mo - 1) - i;
    const yy = Math.floor(index / 12);
    const mm = (index % 12) + 1;
    const id = `${yy}-${pad2(mm)}`;
    const current = i === 0;
    out.push({ id, from: `${id}-01`, to: `${id}-${pad2(current ? d : lastDay(yy, mm))}`, current });
  }
  return out;
}

/** The month a period starts in, as an EsepMonth (the whole month unless `to` says otherwise). */
function monthOfPeriod(p: { from: string; to: string }): EsepMonth {
  return { id: p.from.slice(0, 7), from: p.from, to: p.to, current: false };
}

/** "November 2026"; the current month "December 2026 · to 20 Dec". */
export function esepMonthLabel(m: Pick<EsepMonth, "id" | "to" | "current">, lang: Lang): string {
  const t = makeT(esepInput, lang);
  const [y, mo] = m.id.split("-").map(Number);
  const month = `${t("months").split(" ")[mo - 1]} ${y}`;
  if (!m.current) return month;
  const day = Number(m.to.slice(8, 10));
  const short = makeT(states, lang)("clock.months").split(" ")[mo - 1];
  return t("controls.monthSoFar", { month, date: `${day}\u00A0${short}` });
}

/** The page's first params: the current month (to today), simplified 910, the report in the UI language. */
export function defaultEsepParams(now: number, lang: Lang): EsepParams {
  const m = esepMonths(now, 1)[0];
  return { from: m.from, to: m.to, regime: DEFAULT_ESEP_REGIME, lang };
}

/**
 * True when the period has something to draft: a pass payment, or any income (Kepil fees, other income).
 * §6.7 disables the button when `computed.payments === 0`; payments counts pass payments only, so income is
 * checked too, and "No income in this month" is only said when it is true.
 */
export function esepCanDraft(payload: Pick<EsepPayload, "computed"> | null): boolean {
  if (!payload) return false;
  return payload.computed.payments > 0 || payload.computed.income_kzt > 0;
}

/**
 * The controls' state. The report language follows the UI language until the creator picks one.
 *   const [params, setParams] = useEsepParams();                     // live: the current month
 *   const [params, setParams] = useEsepParams(fixture.params);       // a preview: the fixture's month
 */
export function useEsepParams(initial?: Partial<EsepParams>): [EsepParams, (next: EsepParams) => void] {
  const ui = useLang().lang as EsepLang;
  const now = useNow(60_000);
  const [state, setState] = useState(() => {
    const d = defaultEsepParams(now, ui);
    return {
      from: initial?.from ?? d.from,
      to: initial?.to ?? d.to,
      regime: initial?.regime ?? d.regime,
      /** null: follow the UI language. */
      lang: initial?.lang ?? null,
    } as { from: string; to: string; regime: EsepRegimeId; lang: EsepLang | null };
  });
  const params = useMemo<EsepParams>(
    () => ({ from: state.from, to: state.to, regime: state.regime, lang: state.lang ?? ui }),
    [state, ui],
  );
  const set = useCallback(
    (next: EsepParams) =>
      setState((prev) => ({
        from: next.from,
        to: next.to,
        regime: next.regime,
        // a change of month or regime keeps following the UI language; picking a language pins it
        lang: prev.lang === null && next.lang === ui ? null : next.lang,
      })),
    [ui],
  );
  return [params, set];
}

export interface EsepControlsProps {
  params: EsepParams;
  onChange: (next: EsepParams) => void;
  /** The payload for `params`; null while the first one loads (the button waits for it). */
  payload: EsepPayload | null;
  /** "Draft with Esep" is running: the button shows its spinner and ignores clicks. */
  drafting?: boolean;
  onDraft: () => void;
  /** The screen-reader heading's level. */
  headingLevel?: 2 | 3;
  className?: string;
}

const GROUP_LABEL = "text-small leading-snug font-medium text-ink-2";

export function EsepControls({ params, onChange, payload, drafting = false, onDraft, headingLevel = 2, className }: EsepControlsProps) {
  const t = useT(esepInput);
  const { lang: ui } = useLang();
  const now = useNow(60_000);
  const id = useId();
  const ids = { title: `${id}-title`, month: `${id}-month`, regime: `${id}-regime`, hint: `${id}-hint`, lang: `${id}-lang`, none: `${id}-none` };

  // The last 12 months; a period from elsewhere (a link, a fixture's month) is kept as an extra item.
  const months = useMemo(() => {
    const list = esepMonths(now);
    const chosen = params.from.slice(0, 7);
    return list.some((m) => m.id === chosen) ? list : [...list, monthOfPeriod(params)];
  }, [now, params]);
  const monthId = params.from.slice(0, 7);

  const ready = payload !== null;
  const canDraft = esepCanDraft(payload);
  const noIncome = ready && !canDraft;
  const Heading = headingLevel === 3 ? "h3" : "h2";

  return (
    <section
      data-slot="esep-controls"
      aria-labelledby={ids.title}
      className={cn("surface grid min-w-0 gap-5 p-5 sm:p-6", className)}
    >
      <Heading id={ids.title} className="sr-only">
        {t("controls.title")}
      </Heading>

      {/* Month */}
      <div className="grid gap-2">
        <Label htmlFor={ids.month}>{t("controls.month")}</Label>
        <Select
          value={monthId}
          onValueChange={(v) => {
            const m = months.find((x) => x.id === v);
            if (m) onChange({ ...params, from: m.from, to: m.to });
          }}
        >
          <SelectTrigger id={ids.month} className="w-full tabular-nums" data-esep-month={monthId}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper" className="max-h-80">
            {months.map((m) => (
              <SelectItem key={m.id} value={m.id} className="tabular-nums">
                {esepMonthLabel(m, ui)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Tax regime: vertical, because the tax-kz labels are long */}
      <div className="grid gap-2">
        <span id={ids.regime} className={GROUP_LABEL}>
          {t("controls.regime")}
        </span>
        <ToggleGroup
          type="single"
          orientation="vertical"
          value={params.regime}
          onValueChange={(v) => v && onChange({ ...params, regime: v as EsepRegimeId })}
          aria-labelledby={ids.regime}
          aria-describedby={ids.hint}
          className="w-full"
          data-esep-regime={params.regime}
        >
          {ESEP_REGIME_IDS.map((r) => (
            <ToggleGroupItem
              key={r}
              value={r}
              className="h-auto min-h-11 w-full justify-start gap-3 rounded-chip px-3 py-2.5 text-left whitespace-normal"
            >
              <span
                aria-hidden
                className="grid size-4 shrink-0 place-items-center rounded-full border border-stroke-strong transition-colors duration-(--dur-ui) ease-q group-data-[state=on]/toggle:border-ink"
              >
                <span className="size-2 scale-0 rounded-full bg-ink transition-transform duration-(--dur-ui) ease-q group-data-[state=on]/toggle:scale-100 motion-reduce:transition-none [[data-rm]_&]:transition-none" />
              </span>
              <span className="min-w-0 text-ui text-pretty">{t(`controls.regimes.${r}`)}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <p id={ids.hint} className="text-small text-ink-2 tabular-nums">
          {t(`controls.regimeHint.${params.regime}`, { limit: formatKzt(SELF_EMPLOYED_LIMIT_KZT) })}
        </p>
      </div>

      {/* Report language */}
      <div className="grid gap-2">
        <span id={ids.lang} className={GROUP_LABEL}>
          {t("controls.lang")}
        </span>
        <ToggleGroup
          type="single"
          value={params.lang}
          onValueChange={(v) => v && onChange({ ...params, lang: v as EsepLang })}
          aria-labelledby={ids.lang}
          className="w-full"
          data-esep-lang={params.lang}
        >
          {ESEP_LANGS.map((l) => (
            <ToggleGroupItem key={l} value={l} lang={l} className="h-11 min-w-0 flex-1 px-2 sm:h-10">
              {LANG_NAME[l]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {/* Draft with Esep */}
      <div className="grid gap-3 pt-1">
        <Button
          type="button"
          size="lg"
          className="w-full"
          disabled={!canDraft}
          loading={drafting}
          onClick={onDraft}
          aria-describedby={noIncome ? ids.none : undefined}
          data-esep-draft
        >
          <FileText aria-hidden className="size-[18px]" />
          {t("controls.draft")}
        </Button>
        {noIncome && (
          <p id={ids.none} className="text-small text-ink-2" data-esep-no-income>
            {t("controls.noIncome")}
          </p>
        )}
      </div>
    </section>
  );
}
