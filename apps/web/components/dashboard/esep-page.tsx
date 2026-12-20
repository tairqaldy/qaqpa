"use client";

// The Esep page (flow spec §6.7, R30, R58; job E3): the creator's month in tenge and a tax draft for the accountant.
//   title row   "Esep" (text-h1), one line on what it does, and the export menu (the ledger CSV and the auditor CSV)
//   wallet      the wallet check for the period (LiveReconcile: GET /api/admin/reconcile: match, "nothing to compare"
//               when both sides have no outputs, mismatch with a count, waiting, not checked, with a 44 px recheck);
//               in sample mode SampleReconcile reads the B0 fixture (no request) and adds the live testnet line from
//               README §6 with a link to docs/api-examples/reconcile-live.json. The ledger tab shows the same check.
//   ≥ 1024      two columns, 5/7: left the controls (E1), the wallet check and "What Esep sees" (E1); right the
//               report area, which stays in view (sticky) while it holds the note or the steps
//   < 1024      one column: controls (with the Draft button) → wallet check → report area → "What Esep sees"
//               (closed on a phone). "Draft with Esep" scrolls the report area to the top, so the steps and the
//               tax figure's count-up happen in view.
//   The DOM is in that reading order at every width (the lg grid places the cards), so focus follows the eye.
//   report area empty: the tax the code already worked out (taxFormula: base × rate = tax, or "no tax" in Ledger only),
//               the "Never sent to the AI" chips, and a calm note on what the draft adds; drafting: the four-step
//               loader (E2); then the draft (E2),
//               whose "Print or save PDF" opens /dashboard/esep/print in a new tab (esep-print.tsx). After a
//               change of settings the last draft stays, dimmed and inert, under a line with "Draft again".
// Data: GET /api/admin/esep/payload when the controls change, 300 ms after the last change (the tree dims and says
// "Updating…" meanwhile); POST /api/admin/esep/report on "Draft with Esep". The first success sets
// localStorage["qaqpa:esep:drafted"] = "1" (the overview checklist's fifth row). Sample mode reads the fixtures
// through useAdminApi(): no /api/admin/* request leaves the browser. The export menu in sample mode offers the ledger CSV
// of the fixture and, for the auditor CSV, says why there is nothing to download (no txids in sample data) and links
// docs/verify.md; a printed sample carries a bordered "Sample data" line.
// The moment of this screen is the session's first draft (the tax figure counts up, E2); the rest is calm.
//
// EsepPage (the route's export) is the data shell. EsepWorkbench is the screen with its data source passed in, so
// /styleguide/flow/esep/<fixture> renders the same screen from lib/fixtures/esep.ts with no network.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useReducedMotionConfig } from "motion/react";
import { ArrowUpRight, ChevronDown, CircleHelp, Check, Clock, Download, FileText, Minus, RotateCw } from "lucide-react";
import { toast } from "sonner";
import { NAV_TAB } from "@/components/flow/page-transition";
import { LoadError, LOAD_ERROR_AFTER } from "@/components/flow/load-error";
import { useDelayed } from "@/components/primitives/delayed";
import { StatusChip } from "@/components/primitives/status-chip";
import { PageHead } from "@/components/shell/dashboard-shell";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import type { EsepParams } from "@/lib/esep";
import { REPO_URL } from "@/components/content/links";
import { ledgerHref, taxFormula } from "@/lib/flow/esep-insights";
import { defineDict, type Strings } from "@/lib/i18n/core";
import { LOCALE, makeT, useT } from "@/lib/i18n";
import { esepInput } from "@/lib/i18n/flow/esep-input";
import { esepReport } from "@/lib/i18n/flow/esep-report";
import { ledger } from "@/lib/i18n/ledger";
import { cn } from "@/lib/utils";
import type { EsepPayload, EsepRun } from "@/lib/view-types";
import { EsepControls, esepCanDraft, esepMonthLabel, useEsepParams } from "./esep-controls";
import { esepKzt } from "./esep-insights";
import { Form910Card } from "./form910";
import { EsepReport, type EsepEntrance } from "./esep-report";
import { EsepSteps, type EsepRequestState, type EsepStepNumber } from "./esep-steps";
import { downloadText, LedgerExportMenu } from "./ledger-export";
import { fetchReconcile, type ReconcileDTO } from "./ledger-reconcile";
import { esepPeriod, NeverSent, PayloadTree } from "./payload-tree";
import { ESEP_DRAFTED_KEY } from "./setup-checklist";
import { useAdmin, useAdminApi, type AdminApi, type CsvFormat } from "./use-admin";

// ---------- words (EN, RU and KK complete; the controls, tree, steps and report have their own dictionaries)

const en = {
  page: {
    title: "Esep",
    sub: "Your month's income in tenge and a tax draft for your accountant. You see what the AI gets before anything is sent.",
    /** The line under the page: the public Esep for hire (/esep). */
    hireBefore: "Income that didn't come through Qaqpa? ",
    hireLink: "Esep for hire",
    hireAfter: " drafts from a list of payments.",
  },
  area: {
    /** The report area before the first draft. */
    emptyTitle: "Your draft appears here",
    emptyBody: "Code computes the tax from the payments Esep sees; the AI only explains it. Nothing goes to the AI until you press Draft with Esep.",
    /** A draft exists, but for other settings. {period}: "1–30 Nov 2026", {regime}: the regime label. */
    staleTitle: "The settings changed",
    staleBody: "The last draft was for {period}, {regime}. Draft again for these settings.",
    draftAgain: "Draft again",
    /** {month}: "June 2026". */
    noneTitle: "No income in {month}",
    noneBody: "Pick another month, or look in the ledger to see when payments came in.",
    ledger: "Open the ledger",
    /** Screen readers: the tree's skeleton. */
    loading: "Loading what Esep sees…",
    /** Before the first draft: the tax line code has already computed from the payload (no AI yet). */
    codeTax: "Tax to set aside, worked out by code",
    codeTaxBody: "Draft with Esep for the explanation: the AI puts this in words and adds the notes for your accountant. It gets only what Esep sees.",
  },
  wallet: {
    /** Both sides empty: there is nothing to match. */
    nothing: "Nothing to compare",
    nothingHint: "No pass payments in this period, in the wallet or in the ledger.",
    /** Sample mode, under the sample's wallet check: the live run, README §2 (reconcile-live.json). */
    sampleNote: "This check is sample data. Live on testnet, 19 Dec, 23:27, December: 3 received outputs and 2,721,309\u00A0zat in both the watch-only wallet and the ledger.",
    liveLink: "The server's answer",
  },
  export: {
    /** Sample mode: the auditor CSV has nothing to list, so its dialog explains instead of downloading a header. */
    sampleTitle: "Sample data has no txids",
    sampleBody: "Sample data has no transactions on the chain. Live, this file lists each payment's txid, block height, pool and amount; our real txids are in",
    sampleOk: "OK",
  },
  print: {
    back: "Back to Esep",
    print: "Print or save PDF",
    /** {date}: "20 Dec 2026, 14:00". */
    generated: "Generated {date} by Qaqpa",
    price: "Price",
    total: "Total",
    disclaimer: "This is a draft for your accountant, not a tax filing.",
    testnet: "Testnet: TAZ has no value; tenge figures are for practice.",
    /** A draft made in sample mode: a bordered line under the paper's header. */
    sample: "Sample data: these payments are not from a wallet.",
    empty: {
      title: "Nothing to print yet",
      body: "Open Esep and make a draft first.",
      action: "Open Esep",
    },
  },
};

const ru: Strings<typeof en> = {
  page: {
    title: "Esep",
    sub: "Доход за месяц в тенге и черновик налога для бухгалтера. Вы видите, что получит ИИ, до того как что-либо отправлено.",
    hireBefore: "Доход пришёл не через Qaqpa? ",
    hireLink: "Esep по запросу",
    hireAfter: " составит черновик по списку платежей.",
  },
  area: {
    emptyTitle: "Здесь появится черновик",
    emptyBody: "Налог считает программа по платежам, которые видит Esep; ИИ только объясняет его. Пока вы не нажмёте «Составить черновик», ИИ ничего не получает.",
    staleTitle: "Настройки изменились",
    staleBody: "Последний черновик — за {period}, {regime}. Составьте его заново для новых настроек.",
    draftAgain: "Составить заново",
    noneTitle: "{month}: дохода нет",
    noneBody: "Выберите другой месяц или посмотрите в журнале, когда приходили платежи.",
    ledger: "Открыть журнал",
    loading: "Загружаем, что видит Esep…",
    codeTax: "Отложить на налог — посчитала программа",
    codeTaxBody: "Составьте черновик, чтобы получить объяснение: ИИ опишет это словами и добавит заметки для бухгалтера. Он получит только то, что видит Esep.",
  },
  wallet: {
    nothing: "Сверять нечего",
    nothingHint: "В этом периоде нет платежей за пропуска ни в кошельке, ни в журнале.",
    sampleNote: "Эта сверка — пример. Вживую в тестнете, 19 дек., 23:27, декабрь: 3 полученных выхода и 2\u202F721\u202F309\u00A0zat и в кошельке только для просмотра, и в журнале.",
    liveLink: "Ответ сервера",
  },
  export: {
    sampleTitle: "В примере нет txid",
    sampleBody: "У примера нет транзакций в блокчейне. Вживую в этом файле у каждого платежа есть txid, высота блока, пул и сумма; наши настоящие txid — в",
    sampleOk: "Понятно",
  },
  print: {
    back: "Назад к Esep",
    print: "Печать или PDF",
    generated: "Создано в Qaqpa {date}",
    price: "Цена",
    total: "Итого",
    disclaimer: "Это черновик для бухгалтера, а не налоговая декларация.",
    testnet: "Тестнет: TAZ ничего не стоит; суммы в тенге — для практики.",
    sample: "Пример: эти платежи не из кошелька.",
    empty: {
      title: "Печатать пока нечего",
      body: "Сначала откройте Esep и составьте черновик.",
      action: "Открыть Esep",
    },
  },
};

const kk: Strings<typeof en> = {
  page: {
    title: "Esep",
    sub: "Айлық табыс теңгемен және бухгалтерге арналған салық жобасы. ЖИ не алатынын ештеңе жіберілмей тұрып көресіз.",
    hireBefore: "Табыс Qaqpa арқылы келмеді ме? ",
    hireLink: "Сұраныс бойынша Esep",
    hireAfter: " төлемдер тізімінен жоба жасайды.",
  },
  area: {
    emptyTitle: "Жоба осында шығады",
    emptyBody: "Салықты Esep көретін төлемдерден бағдарлама есептейді; ЖИ тек түсіндіреді. «Esep жобасын жасау» батырмасын баспайынша, ЖИ ештеңе алмайды.",
    staleTitle: "Баптаулар өзгерді",
    staleBody: "Соңғы жоба: {period}, {regime}. Жаңа баптаулар үшін қайта жасаңыз.",
    draftAgain: "Қайта жасау",
    noneTitle: "{month}: табыс жоқ",
    noneBody: "Басқа айды таңдаңыз немесе төлемдердің қашан келгенін тізілімнен қараңыз.",
    ledger: "Тізілімді ашу",
    loading: "Esep көретін деректер жүктелуде…",
    codeTax: "Салыққа қалдыру — бағдарлама есептеді",
    codeTaxBody: "Түсіндірме үшін Esep жобасын жасаңыз: ЖИ мұны сөзбен жазып, бухгалтерге ескертпелер қосады. Ол тек Esep көретінді алады.",
  },
  wallet: {
    nothing: "Салыстыратын ештеңе жоқ",
    nothingHint: "Бұл кезеңде рұқсатнама төлемі әмиянда да, тізілімде де жоқ.",
    sampleNote: "Бұл тексеру — үлгі. Тестілік желіде тікелей, 19 жел., 23:27, желтоқсан: 3 алынған шығыс және 2\u202F721\u202F309\u00A0zat бақылау әмиянында да, тізілімде де бар.",
    liveLink: "Сервер жауабы",
  },
  export: {
    sampleTitle: "Үлгіде txid жоқ",
    sampleBody: "Үлгі деректердің блокчейнде транзакциясы жоқ. Нақты серверде бұл файлда әр төлемнің txid-і, блок биіктігі, пулы және сомасы болады; біздің нақты txid-тер мына файлда:",
    sampleOk: "Түсінікті",
  },
  print: {
    back: "Esep-ке оралу",
    print: "Басып шығару немесе PDF",
    generated: "Qaqpa жасады: {date}",
    price: "Бағасы",
    total: "Барлығы",
    disclaimer: "Бұл бухгалтерге арналған жоба, салық декларациясы емес.",
    testnet: "Тестілік желі: TAZ-тың құны жоқ; теңгедегі сомалар тек жаттығу үшін.",
    sample: "Үлгі деректер: бұл төлемдер әмияннан емес.",
    empty: {
      title: "Әзірге басып шығаратын ештеңе жоқ",
      body: "Алдымен Esep-ті ашып, жоба жасаңыз.",
      action: "Esep-ті ашу",
    },
  },
};

export const esepPage = defineDict({ en, ru, kk });

// ---------- the data source

/** Where the screen gets its numbers: the admin API (live or sample) or, in a preview, the fixtures. */
export interface EsepSource {
  /** GET /api/admin/esep/payload */
  payload(p: EsepParams): Promise<EsepPayload>;
  /** POST /api/admin/esep/report */
  report(p: EsepParams): Promise<EsepRun>;
}

/** §6.7: the payload is asked for this long after the last change of the controls. */
export const PAYLOAD_DEBOUNCE_MS = 300;
/** A failed payload load tries again by itself after this long (three times, then the inline error). */
const RETRY_MS = 3000;

const keyOf = (p: EsepParams) => `${p.from}|${p.to}|${p.regime}|${p.lang}`;

/** Where the real txids of the live runs are listed, and how to check them (the sample's auditor CSV points here). */
const VERIFY_URL = `${REPO_URL}/blob/main/docs/verify.md`;

/** The month a period covers, if it is exactly one calendar month (as ledger-reconcile.tsx asks the server). */
function wholeMonth(from: string, to: string): string | null {
  const m = from.slice(0, 7);
  if (!from.endsWith("-01") || to.slice(0, 7) !== m) return null;
  const [y, mo] = m.split("-").map(Number);
  return Number(to.slice(8)) === new Date(Date.UTC(y, mo, 0)).getUTCDate() ? m : null;
}

/** The checklist's fifth row (components/dashboard/setup-checklist.tsx reads it). */
function markDrafted() {
  try {
    window.localStorage.setItem(ESEP_DRAFTED_KEY, "1");
  } catch {}
}

// ---------- the route's component: the data shell

export function EsepPage() {
  const admin = useAdminApi();
  const source = useMemo<EsepSource>(
    () => ({ payload: (p) => admin.get.esepPayload(p), report: (p) => admin.post.esepReport(p) }),
    [admin],
  );
  return (
    <EsepWorkbench
      source={source}
      extra={<Form910Card />}
      onDrafted={markDrafted}
      wallet={({ from, to }) =>
        admin.sample ? <SampleReconcile key={`${from}:${to}`} from={from} to={to} /> : <LiveReconcile key={`${from}:${to}`} from={from} to={to} />
      }
      actions={({ from, to }) => (admin.sample ? <EsepExportMenu from={from} to={to} csv={admin.get.csv} /> : <LedgerExportMenu from={from} to={to} />)}
    />
  );
}

// ---------- the screen

type Period = { from: string; to: string };

interface Draft {
  /** One per press of "Draft with Esep": a retry keeps it, so the loader keeps its place. */
  id: number;
  key: string;
  params: EsepParams;
  request: EsepRequestState;
  error: unknown;
  run: EsepRun | null;
  /** Previews: the loader frozen at this step. */
  step?: EsepStepNumber;
}

export interface EsepWorkbenchProps {
  source: EsepSource;
  /** The controls' first values (a preview's month); default: the current month, simplified, the UI language. */
  initialParams?: Partial<EsepParams>;
  /** A payload already in hand for the first params (previews): no skeleton. */
  initialPayload?: EsepPayload | null;
  /** A draft already made for the first params (previews). */
  initialRun?: EsepRun | null;
  /** Previews: the step loader frozen at this step, as if "Draft with Esep" was just pressed. */
  frozenStep?: EsepStepNumber;
  /** How the tax figure arrives (EsepReport): the session's first draft counts up, later ones roll. */
  entrance?: EsepEntrance;
  /** The wallet check for the period the payload is asked for. */
  wallet?: (period: Period) => ReactNode;
  /** The title row's actions for that period (the export menu). */
  actions?: (period: Period) => ReactNode;
  /** Under the report: the 910.00 form card (form910.tsx). */
  extra?: ReactNode;
  /** A draft came back from the server. */
  onDrafted?: (run: EsepRun) => void;
}

export function EsepWorkbench({
  source,
  initialParams,
  initialPayload = null,
  initialRun = null,
  frozenStep,
  entrance = "auto",
  wallet,
  actions,
  extra,
  onDrafted,
}: EsepWorkbenchProps) {
  const t = useT(esepPage);
  const tr = useT(esepReport);
  const [params, setParams] = useEsepParams(initialParams);
  const key = keyOf(params);

  // The payload is asked for 300 ms after the last change; the first load goes at once.
  const [asked, setAsked] = useState<EsepParams>(params);
  const askedKey = keyOf(asked);
  useEffect(() => {
    if (askedKey === key) return;
    const id = setTimeout(() => setAsked(params), PAYLOAD_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [askedKey, key, params]);

  const [loaded, setLoaded] = useState<{ key: string; payload: EsepPayload } | null>(() =>
    initialPayload ? { key: keyOf(params), payload: initialPayload } : null,
  );
  const [failed, setFailed] = useState<{ key: string; error: unknown; count: number } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    const k = keyOf(asked);
    source.payload(asked).then(
      (payload) => {
        if (!alive) return;
        setLoaded({ key: k, payload });
        setFailed(null);
      },
      (error: unknown) => {
        if (!alive) return;
        setFailed((f) => ({ key: k, error, count: f?.key === k ? f.count + 1 : 1 }));
      },
    );
    return () => {
      alive = false;
    };
  }, [source, asked, attempt]);

  const failedHere = failed?.key === askedKey ? failed : null;
  const signedOut = failedHere?.error instanceof ApiError && failedHere.error.code === "unauthorized";
  useEffect(() => {
    if (!failedHere || failedHere.count >= LOAD_ERROR_AFTER || signedOut) return;
    const id = setTimeout(() => setAttempt((a) => a + 1), RETRY_MS);
    return () => clearTimeout(id);
  }, [failedHere, signedOut]);
  const loadError = failedHere && (failedHere.count >= LOAD_ERROR_AFTER || signedOut) ? failedHere.error : null;

  const payload = loaded?.payload ?? null;
  const reloading = payload !== null && loaded?.key !== key;
  // The Draft button may use the last payload while a new regime or language loads (same month, same answer to
  // "is there anything to draft"); a new month waits for its own payload.
  const samePeriod = loaded !== null && loaded.payload.period.from === params.from && loaded.payload.period.to === params.to;
  const controlsPayload = samePeriod ? payload : null;
  const firstLoad = payload === null && !loadError;
  const showSkeleton = useDelayed(firstLoad);

  // Drafting.
  const [draft, setDraft] = useState<Draft | null>(() =>
    frozenStep ? { id: 0, key: keyOf(params), params, request: "pending", error: null, run: null, step: frozenStep } : null,
  );
  const [shown, setShown] = useState<{ key: string; run: EsepRun } | null>(() => (initialRun ? { key: keyOf(params), run: initialRun } : null));
  const seq = useRef(0);
  const onDraftedRef = useRef(onDrafted);
  useEffect(() => {
    onDraftedRef.current = onDrafted;
  });

  // Below 1024 px the report area sits under the controls, often below the fold: a new draft brings it to the top,
  // so the steps and then the tax figure's count-up are seen. A retry keeps its place; a frozen preview doesn't move.
  const areaRef = useRef<HTMLElement>(null);
  const reduced = useReducedMotionConfig() ?? false;
  const reducedRef = useRef(reduced);
  useEffect(() => {
    reducedRef.current = reduced;
  });
  const scrollId = draft && draft.step === undefined ? draft.id : null;
  useEffect(() => {
    if (scrollId === null || !window.matchMedia("(max-width: 1023.98px)").matches) return;
    areaRef.current?.scrollIntoView({ block: "start", behavior: reducedRef.current ? "auto" : "smooth" });
  }, [scrollId]);

  const post = useCallback(
    async (id: number, p: EsepParams) => {
      try {
        const run = await source.report(p);
        if (seq.current !== id) return;
        setDraft((d) => (d && d.id === id ? { ...d, request: "ok", run, error: null } : d));
        onDraftedRef.current?.(run);
      } catch (error) {
        if (seq.current !== id) return;
        setDraft((d) => (d && d.id === id ? { ...d, request: "error", error } : d));
      }
    },
    [source],
  );

  const startDraft = () => {
    const id = ++seq.current;
    const p = params;
    setDraft({ id, key: keyOf(p), params: p, request: "pending", error: null, run: null });
    void post(id, p);
  };
  // "Draft again" leaves with the stale line it sits in: focus moves to the report area, where the steps now run.
  const draftAgain = () => {
    startDraft();
    requestAnimationFrame(() => areaRef.current?.focus({ preventScroll: true }));
  };
  const retry = () => {
    if (!draft) return;
    const id = draft.id;
    setDraft({ ...draft, request: "pending", error: null });
    void post(id, draft.params);
  };
  const ready = () => {
    if (!draft?.run) return;
    setShown({ key: draft.key, run: draft.run });
    setDraft(null);
  };

  // ---------- the report area

  let area: ReactNode;
  /** The note and the steps are short: they stay in view beside a long tree (≥ 1024). A report scrolls with the page. */
  let pinned = true;
  if (draft) {
    area = (
      <EsepSteps
        key={draft.id}
        request={draft.request}
        step={draft.step}
        error={draft.error}
        period={{ from: draft.params.from, to: draft.params.to }}
        onReady={ready}
        onRetry={retry}
      />
    );
  } else if (shown && (shown.key === key || !(controlsPayload && !esepCanDraft(controlsPayload)))) {
    // The draft for these settings; or the last one, dimmed and inert under a line, when the settings changed (so
    // flipping the regime to compare, then back, shows the same draft again). One element either way: no remount.
    const stale = shown.key !== key;
    const regime = makeT(esepInput, t.lang)(`controls.regimes.${shown.run.payload.regime.id}`);
    const period = esepPeriod(shown.run.payload.period.from, shown.run.payload.period.to, t.lang);
    pinned = false;
    area = (
      <div className="grid min-w-0 gap-4">
        {stale && (
          <div
            role="status"
            data-slot="esep-stale"
            className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3 rounded-card border border-stroke-strong bg-glass-strong px-4 py-3 sm:px-5"
          >
            <p className="min-w-0 flex-1 basis-60 text-small text-pretty text-ink">
              <span className="font-medium">{t("area.staleTitle")}.</span> {t("area.staleBody", { period, regime })}
            </p>
            <Button variant="secondary" size="md" onClick={draftAgain} disabled={!esepCanDraft(controlsPayload)}>
              <RotateCw aria-hidden /> {t("area.draftAgain")}
            </Button>
          </div>
        )}
        <div inert={stale} className={cn("min-w-0 transition-opacity duration-(--dur-ui) ease-q", stale && "opacity-50 select-none")}>
          <EsepReport run={shown.run} entrance={entrance} />
        </div>
      </div>
    );
  } else if (controlsPayload && !esepCanDraft(controlsPayload)) {
    const month = esepMonthLabel({ id: params.from.slice(0, 7), to: params.to, current: false }, t.lang);
    area = (
      <AreaNote
        title={t("area.noneTitle", { month })}
        body={t("area.noneBody")}
        action={
          <Button asChild variant="secondary" size="md">
            <Link href={ledgerHref({ from: params.from, to: params.to })} transitionTypes={NAV_TAB}>
              {t("area.ledger")}
            </Link>
          </Button>
        }
      />
    );
  } else {
    // Before the first draft the right column is not empty: the tax line code has already worked out from the payload
    // (for exactly these settings), and what never reaches the AI. The draft adds the AI's words, not the figure.
    const exact = loaded?.key === key ? loaded.payload : null;
    const formula = exact ? taxFormula(exact) : undefined;
    area = (
      <AreaNote title={t("area.emptyTitle")} body={exact ? t("area.codeTaxBody") : t("area.emptyBody")}>
        {exact && (
          <div data-slot="esep-code-tax" className="grid w-full max-w-[34rem] gap-1.5 rounded-card border border-stroke px-4 py-3.5 lg:justify-items-center">
            <p className="text-label">{formula ? t("area.codeTax") : tr("report.tax.none")}</p>
            {formula && (
              <p className="text-h3 text-ink tabular-nums [overflow-wrap:anywhere]">
                {tr("report.tax.formula", { base: esepKzt(formula.baseKzt, t.lang), rate: formula.ratePct.toLocaleString(LOCALE[t.lang]), tax: esepKzt(formula.taxKzt, t.lang) })}
              </p>
            )}
          </div>
        )}
        <NeverSent className="pt-1 lg:justify-items-center [&_ul]:lg:justify-center" />
      </AreaNote>
    );
  }

  // ---------- "What Esep sees"

  let tree: ReactNode;
  if (loadError) {
    tree = (
      <LoadError
        error={loadError}
        retry={() => {
          setFailed(null);
          setAttempt((a) => a + 1);
        }}
      >
        {payload && <PayloadTree payload={payload} />}
      </LoadError>
    );
  } else if (payload) {
    tree = <PayloadTree payload={payload} pending={reloading} />;
  } else {
    tree = showSkeleton ? <TreeSkeleton label={t("area.loading")} /> : <div aria-hidden className="hidden h-[360px] lg:block" />;
  }

  const period = { from: asked.from, to: asked.to };

  return (
    <>
      <PageHead title={t("page.title")} sub={t("page.sub")} actions={actions?.(period)} />

      {/* One column below 1024 px, in this DOM order; from 1024 px the grid puts the area on the right, across all rows,
          and the last row takes the spare height, so the tree stays right under the controls however tall the report. */}
      <div
        className={cn(
          "grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-12 lg:items-start",
          wallet ? "lg:grid-rows-[auto_auto_1fr]" : "lg:grid-rows-[auto_1fr]",
        )}
      >
        <EsepControls
          className="lg:col-span-5 lg:col-start-1 lg:row-start-1"
          params={params}
          onChange={setParams}
          payload={controlsPayload}
          drafting={draft !== null && draft.request === "pending"}
          onDraft={startDraft}
        />
        {wallet && (
          <div className="min-w-0 rounded-control border border-stroke px-4 py-2.5 lg:col-span-5 lg:col-start-1 lg:row-start-2">{wallet(period)}</div>
        )}
        <section
          ref={areaRef}
          tabIndex={-1}
          aria-label={tr("report.region")}
          data-slot="esep-area"
          className={cn(
            "grid min-w-0 scroll-mt-[calc(7.5rem+env(safe-area-inset-top))] outline-none lg:col-span-7 lg:col-start-6 lg:row-start-1",
            wallet ? "lg:row-span-3" : "lg:row-span-2",
            pinned && "lg:sticky lg:top-6 lg:self-start",
          )}
        >
          {area}
        </section>
        <div className={cn("min-w-0 lg:col-span-5 lg:col-start-1", wallet ? "lg:row-start-3" : "lg:row-start-2")}>{tree}</div>
      </div>

      {extra}

      <p className="text-small text-ink-2">
        {t("page.hireBefore")}
        <Link href="/esep" className="font-medium text-ink underline decoration-stroke-strong underline-offset-4 transition-colors duration-(--dur-ui) ease-q hover:decoration-ink">
          {t("page.hireLink")}
        </Link>
        {t("page.hireAfter")}
      </p>
    </>
  );
}

/** The report area when there is no draft to show: a quiet dashed box, no motion of its own. */
function AreaNote({ title, body, action, children }: { title: string; body: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <div
      data-slot="esep-area-note"
      className="grid min-w-0 content-center justify-items-start gap-3 rounded-hero border border-dashed border-stroke-strong p-5 sm:p-8 lg:min-h-80 lg:justify-items-center lg:text-center"
    >
      <span aria-hidden className="glass-strong hidden size-12 place-items-center rounded-full text-ink lg:grid">
        <FileText className="size-5" strokeWidth={1.75} />
      </span>
      <h2 className="text-h3 text-balance text-ink">{title}</h2>
      {children}
      <p className="max-w-[48ch] text-small text-pretty text-ink-2">{body}</p>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

/** "What Esep sees" while the first payload loads (shown after 200 ms, kept 400 ms; §7.1 "tree card × 360"). */
function TreeSkeleton({ label }: { label: string }) {
  const widths = ["w-24", "w-20", "w-28", "w-16", "w-24", "w-20", "w-28"];
  return (
    <div role="status" aria-busy="true" className="surface grid h-[360px] content-start gap-3 p-5 sm:p-6">
      <span className="sr-only">{label}</span>
      <Skeleton className="h-4 w-1/2 rounded-chip" />
      <Skeleton className="h-3 w-4/5 rounded-chip" />
      <div className="mt-2 grid">
        {widths.map((w, i) => (
          <div key={i} className="flex h-9 items-center justify-between gap-4 border-b border-stroke last:border-b-0">
            <Skeleton className={cn("h-2.5 rounded-chip", w)} />
            <Skeleton className="h-3 w-14 rounded-chip" />
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- the wallet check without a request (sample mode, previews)

/**
 * The wallet check badge drawn from a ReconcileDTO, the way ReconcileBadge draws the server's answer (same words,
 * same chips), but static: no request and no "Check again". `data` null after loading: not checked.
 */
export function ReconcileView({
  data,
  loading = false,
  sample = false,
  onRecheck,
}: {
  data: ReconcileDTO | null;
  loading?: boolean;
  sample?: boolean;
  /** Live: "Check again" (the 44 px icon button at the end of the line). */
  onRecheck?: () => void;
}) {
  const t = useT(ledger);
  const tp = useT(esepPage);
  const muted = "border-stroke text-ink-3";
  const waiting = data ? data.waitingForRate.length + (data.waitingForPoll?.length ?? 0) : 0;
  let chip: ReactNode;
  let hint: string;
  if (loading && !data) {
    chip = <StatusChip tone="live" label={t("reconcile.checking")} />;
    hint = "";
  } else if (data && data.match === true && reconcileEmpty(data)) {
    // Zero outputs on both sides "match", but there was nothing to match: say so instead of a check mark.
    chip = <StatusChip tone="neutral" label={tp("wallet.nothing")} icon={<Minus aria-hidden />} className={muted} />;
    hint = tp("wallet.nothingHint");
  } else if (data && data.match === true) {
    chip = <StatusChip tone="neutral" label={t("reconcile.match")} icon={<Check aria-hidden />} />;
    hint = t("reconcile.matchHint", { n: data.ledgerOutputs });
  } else if (data && data.match === false) {
    const n = Math.max(1, data.missing.length + data.extra.length);
    chip = <StatusChip tone="problem" label={t("reconcile.mismatch", { n })} />;
    hint = t("reconcile.mismatchHint", { missing: data.missing.length, extra: data.extra.length });
    if (waiting > 0) hint += ` ${t("reconcile.waitingHint", { n: waiting })}`;
  } else if (data && data.reason === "pending") {
    chip = <StatusChip tone="neutral" label={t("reconcile.pending")} icon={<Clock aria-hidden />} className={muted} />;
    hint = t("reconcile.pendingHint", { n: Math.max(1, waiting) });
  } else {
    chip = <StatusChip tone="neutral" label={t("reconcile.unknown")} icon={<CircleHelp aria-hidden />} className={muted} />;
    hint = data?.reason === "simulated" ? t("reconcile.simulatedHint") : data?.reason === "zecd_unreachable" ? t("reconcile.zecdHint") : t("reconcile.errorHint");
  }
  return (
    <div className="grid min-w-0 gap-2" data-slot="esep-wallet">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5" aria-live="polite">
        <span className="eyebrow">{t("reconcile.label")}</span>
        {chip}
        {hint && <p className="min-w-0 basis-full text-xs text-ink-3 sm:basis-auto sm:flex-1">{hint}</p>}
        {onRecheck && !loading && (
          <Button variant="ghost" size="icon-sm" onClick={onRecheck} aria-label={t("reconcile.recheck")} title={t("reconcile.recheck")}>
            <RotateCw aria-hidden />
          </Button>
        )}
      </div>
      {sample && <LiveReconcileNote />}
    </div>
  );
}

/** A wallet check with no output on either side: nothing was compared. */
export function reconcileEmpty(d: Pick<ReconcileDTO, "walletOutputs" | "ledgerOutputs">): boolean {
  return d.walletOutputs === 0 && d.ledgerOutputs === 0;
}

/** The live record behind the sample's wallet check (README §2, docs/api-examples/reconcile-live.json). */
export const RECONCILE_LIVE_URL = `${REPO_URL}/blob/main/docs/api-examples/reconcile-live.json`;

/**
 * Sample mode, under the sample's wallet check: the check is made up here, so say so, and point at the one that ran
 * live on testnet (19 Dec, 23:27: December, 3 outputs and 2,721,309 zat on both sides).
 */
export function LiveReconcileNote({ className }: { className?: string }) {
  const t = useT(esepPage);
  return (
    <p data-slot="reconcile-live" className={cn("min-w-0 text-xs text-pretty text-ink-2 tabular-nums", className)}>
      {t("wallet.sampleNote")}{" "}
      <a
        href={RECONCILE_LIVE_URL}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 font-medium whitespace-nowrap text-ink underline decoration-stroke-strong underline-offset-4 transition-colors duration-(--dur-ui) ease-q hover:decoration-ink"
      >
        {t("wallet.liveLink")}
        <ArrowUpRight aria-hidden className="size-3" />
      </a>
    </p>
  );
}

/**
 * Live: GET /api/admin/reconcile for the period (ledger-reconcile.tsx fetchReconcile), drawn by ReconcileView, so an
 * empty period reads "Nothing to compare" rather than a match. "Check again" asks once more; a server without the
 * route (404) or a refused token leaves the line at "Not checked" with no button.
 */
export function LiveReconcile({ from, to }: Period) {
  const month = wholeMonth(from, to);
  const load = useCallback(() => fetchReconcile(month ? { month } : { from, to }), [month, from, to]);
  const { data, error, loading, refresh } = useAdmin(load);
  const final = error && (error.code === "not_found" || error.code === "unauthorized");
  return <ReconcileView data={data} loading={loading} onRecheck={final ? undefined : () => void refresh()} />;
}

/** Sample mode: the B0 fixture's answer through useAdminApi (after its 250 ms), never the network; the live record under it. */
export function SampleReconcile({ from, to }: Period) {
  const month = wholeMonth(from, to);
  const load = useCallback(({ get }: AdminApi) => get.reconcile(month ? { month } : { from, to }), [month, from, to]);
  const { data, loading } = useAdmin(load);
  return <ReconcileView data={data} loading={loading} sample />;
}

// ---------- the export menu with its CSV source passed in (sample mode, previews)

/**
 * The same menu as LedgerExportMenu (the ledger CSV, and the auditor CSV behind its confirmation), reading the CSV
 * from `csv`: in sample mode useAdminApi().get.csv, so nothing reaches the server. With `sample` (the default: sample
 * mode and previews, whose fixtures hold no txids) the auditor item downloads nothing: its dialog says what the live
 * file holds and where our real txids are (docs/verify.md), instead of handing over an empty file.
 */
export function EsepExportMenu({
  from,
  to,
  csv,
  sample = true,
}: Period & { csv: (from: string, to: string, format?: CsvFormat) => Promise<string>; sample?: boolean }) {
  const t = useT(ledger);
  const tp = useT(esepPage);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  async function run(format: CsvFormat) {
    setBusy(true);
    try {
      const text = await csv(from, to, format);
      downloadText(format === "ledger" ? `qaqpa-ledger-${from}-${to}.csv` : `qaqpa-auditor-${from}-${to}.csv`, text);
    } catch {
      toast.error(t("export.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" disabled={busy}>
            <Download aria-hidden /> {t("export.menu")} <ChevronDown aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => void run("ledger")}>{t("export.csv")}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setAsking(true)}>{t("export.auditor")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          {sample ? (
            <>
              <AlertDialogHeader className="place-items-start text-left">
                <AlertDialogTitle>{tp("export.sampleTitle")}</AlertDialogTitle>
                <AlertDialogDescription>
                  {tp("export.sampleBody")}{" "}
                  <a
                    href={VERIFY_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-ink underline decoration-stroke-strong underline-offset-4 hover:decoration-ink"
                  >
                    docs/verify.md
                  </a>
                  .
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogAction>{tp("export.sampleOk")}</AlertDialogAction>
              </AlertDialogFooter>
            </>
          ) : (
            <>
              <AlertDialogHeader className="place-items-start text-left">
                <AlertDialogTitle>{t("export.auditorTitle")}</AlertDialogTitle>
                <AlertDialogDescription>{t("export.auditorBody")}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("export.cancel")}</AlertDialogCancel>
                <AlertDialogAction onClick={() => void run("auditor")}>{t("export.auditorConfirm")}</AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
