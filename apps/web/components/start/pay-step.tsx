"use client";

import { useCallback, useEffect, useState, ViewTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, FlaskConical, Loader2, Smartphone, Ticket } from "lucide-react";
import { BOT_HANDLE, BOT_URL } from "@/components/content/links";
import { NAV_FORWARD, NAV_TO_PASS } from "@/components/flow/page-transition";
import { useNetwork } from "@/components/primitives/network";
import { StatusChip } from "@/components/primitives/status-chip";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/api";
import type { PassDTO, PassStatus, PlanDTO } from "@/lib/dto";
import { statusView } from "@/lib/flow/status";
import { formatKzt } from "@/lib/format";
import { defineDict, useT } from "@/lib/i18n";
import { common } from "@/lib/i18n/common";
import { start } from "@/lib/i18n/start";
import { Note } from "./step";
import type { StartProgress } from "./progress";

const PLAN = "practice";
const BOT = BOT_HANDLE.replace(/^@/, "");
export const PAID: PassStatus[] = ["active", "grace", "expired"];
const PAYING: PassStatus[] = ["awaiting", "seen", "partial"];
/** While a practice pass is unpaid, look again this often (only when the tab is visible). */
const POLL_MS = 15_000;

/** `other`: a plan the server does sell, for the demo-mode note (null when the plan list didn't load). */
type PlanState = { kind: "loading" } | { kind: "ready"; plan: PlanDTO } | { kind: "missing"; other: PlanDTO | null };

/**
 * A demo server without the practice plan (a demo database seeded before it had one): step 3 points to the demo
 * channel's pass instead of the live bot, so "Make a test payment" still ends at a checkout that the pass page's
 * "Simulate payment" pays. The live server has the practice plan; there the bot line stays.
 */
const demoCopy = defineDict({
  en: {
    line: "This demo server has no practice pass. The demo channel's pass opens the same checkout, and its Simulate payment button pays it for you.",
    open: "Open {plan}",
  },
  ru: {
    line: "На этом демо-сервере нет учебного пропуска. Пропуск демо-канала открывает ту же страницу оплаты, а кнопка «Имитировать оплату» оплачивает его за вас.",
    open: "Открыть «{plan}»",
  },
  kk: {
    line: "Бұл демо серверде оқу рұқсатнамасы жоқ. Демо арнаның рұқсатнамасы сол төлем бетін ашады, ал «Төлемді симуляциялау» батырмасы оны сіз үшін төлейді.",
    open: "«{plan}» ашу",
  },
});
type PassState =
  | { kind: "idle" }
  | { kind: "checking" }
  /** `justIn`: when this visit saw the pass turn paid after a paying status (§1.1.1: "You're in" for 10 min). */
  | { kind: "status"; pass: PassDTO; justIn: number | null }
  | { kind: "gone" }
  | { kind: "offline" };

/**
 * Step 3: a real payment. POST /api/passes for the "practice" plan (1 day, priced at 100 ₸ in TAZ) and
 * open the real pass page with ?from=start. When a practice pass from this browser exists, show its live
 * status instead of making another one: on arrival, when the tab comes back, and every 15 s while unpaid.
 * The pass card is the `pay-card` shared element (flow spec §1.5). Both ways to the pass page navigate with
 * NAV_TO_PASS: the card grows into the pass page's pay card when that card commits at once, and into the
 * card of the pass skeleton (loading.tsx) when that commits first (view-transitions.css names both).
 * The chip follows §1.1.1 (statusView): "You're in" only when this visit watched the payment land, so a
 * later visit to a paid pass reads Active.
 */
export function PayStep({
  progress,
  update,
  onCreated,
}: {
  progress: StartProgress;
  update: (patch: Partial<StartProgress>) => void;
  /** The Mini App: open the new pass's page through Telegram and stay here, instead of navigating to it. */
  onCreated?: (token: string) => void;
}) {
  const t = useT(start);
  const td = useT(demoCopy);
  const { demo } = useNetwork();
  const router = useRouter();
  const [plan, setPlan] = useState<PlanState>({ kind: "loading" });
  const [pass, setPass] = useState<PassState>({ kind: "idle" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const token = progress.pass?.token ?? null;

  useEffect(() => {
    let alive = true;
    api
      .plans()
      .then((plans) => {
        if (!alive) return;
        const p = plans.find((x) => x.slug === PLAN);
        setPlan(p ? { kind: "ready", plan: p } : { kind: "missing", other: plans[0] ?? null });
      })
      .catch(() => alive && setPlan({ kind: "missing", other: null }));
    return () => {
      alive = false;
    };
  }, []);

  // The practice pass's status: once on arrival and whenever the tab comes back (after paying in a wallet).
  const check = useCallback(async () => {
    if (!token) return;
    setPass((s) => (s.kind === "status" ? s : { kind: "checking" }));
    try {
      const p = await api.getPass(token);
      const at = Date.now();
      setPass((prev) => {
        const kept = prev.kind === "status" ? prev.justIn : null;
        const landed = prev.kind === "status" && PAYING.includes(prev.pass.status) && (p.status === "active" || p.status === "grace");
        return { kind: "status", pass: p, justIn: kept ?? (landed ? at : null) };
      });
      if (PAID.includes(p.status) && !progress.paid) update({ paid: true, pass: { token, number: p.number } });
    } catch (e) {
      if (e instanceof ApiError && e.code === "not_found") {
        setPass({ kind: "gone" });
        update({ pass: null });
      } else setPass({ kind: "offline" });
    }
  }, [token, progress.paid, update]);

  const paidNow = pass.kind === "status" && PAID.includes(pass.pass.status);
  useEffect(() => {
    if (!token || paidNow) return;
    const id = setInterval(() => document.visibilityState === "visible" && void check(), POLL_MS);
    return () => clearInterval(id);
  }, [token, paidNow, check]);

  useEffect(() => {
    if (!token) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved pass's status once on arrival
    void check();
    const onVisible = () => document.visibilityState === "visible" && void check();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [token, check]);

  // Back after "Make a test payment": begin() keeps the button busy until the pass page takes over, and Next keeps
  // this page mounted but hidden (React Activity) once it has, so busy would survive and the button would read
  // "Creating your pass…" for good. Hiding the page runs this cleanup; a restore from the back-forward cache runs no
  // effects, so pageshow covers it (join-page.tsx does the same).
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setBusy(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => {
      window.removeEventListener("pageshow", onShow);
      setBusy(false);
    };
  }, []);

  async function begin() {
    setBusy(true);
    setError(false);
    try {
      const res = await api.createPass(PLAN);
      update({ pass: { token: res.token } });
      if (onCreated) {
        setBusy(false);
        onCreated(res.token);
        return;
      }
      router.push(`/p/${encodeURIComponent(res.token)}?from=start`, { transitionTypes: NAV_TO_PASS });
    } catch {
      setError(true);
      setBusy(false);
    }
  }

  const price = plan.kind === "ready" ? formatKzt(plan.plan.price.kzt) : null;
  const view = pass.kind === "status" ? statusView("pass", pass.pass, { justIn: pass.justIn ?? undefined }) : null;
  const statusLine =
    pass.kind === "status" && view
      ? PAID.includes(pass.pass.status)
        ? t("pay.paid")
        : view.key === "seen"
          ? t("pay.seen")
          : view.key === "partial"
            ? t("pay.partial")
            : t("pay.notPaid")
      : null;

  return (
    <>
      <p className="text-body text-ink-2">{price ? t("pay.lead", { price }) : t("pay.leadNoPrice")}</p>

      {plan.kind === "missing" && demo && plan.other ? (
        <Note icon={<FlaskConical />}>
          <p>{td("line")}</p>
          <Button asChild variant="secondary" size="sm" className="mt-3 h-auto min-h-9 py-1.5 text-balance whitespace-normal">
            <Link href={`/join/${encodeURIComponent(plan.other.slug)}`} transitionTypes={NAV_FORWARD}>
              {td("open", { plan: plan.other.title })}
              <ArrowRight aria-hidden />
            </Link>
          </Button>
        </Note>
      ) : plan.kind === "missing" ? (
        <Note icon={<AlertCircle />}>
          <p>{t("pay.unavailable")}</p>
          <Button asChild variant="secondary" size="sm" className="mt-3">
            <a href={BOT_URL} target="_blank" rel="noopener noreferrer">
              {t("pay.bot", { bot: BOT })}
              <ArrowRight aria-hidden />
            </a>
          </Button>
        </Note>
      ) : token && pass.kind !== "gone" ? (
        <PayCard>
          <div data-pay-card="" className="grid gap-4 rounded-control border border-stroke-strong bg-glass p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="grid gap-0.5">
                <p className="text-label">{t("pay.yours")}</p>
                <p className="text-h3">
                  {pass.kind === "status" ? t("pay.number", { n: pass.pass.number }) : t("pay.plan")}
                </p>
              </div>
              {view && <StatusChip kind="pass" status={view.key} />}
              {pass.kind === "checking" && <Loader2 className="size-4 animate-spin text-ink-3 motion-reduce:animate-none" aria-label={t("pay.checking")} />}
            </div>
            <p className="text-small" aria-live="polite">
              {statusLine ?? (pass.kind === "offline" ? t("pay.offline") : t("pay.checking"))}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link href={`/p/${encodeURIComponent(token)}?from=start`} transitionTypes={NAV_TO_PASS}>
                  {t("pay.open")}
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
              {plan.kind === "ready" && (
                <Button variant="ghost" size="sm" onClick={begin} disabled={busy}>
                  {busy ? t("pay.creating") : t("pay.again")}
                </Button>
              )}
            </div>
          </div>
        </PayCard>
      ) : (
        <div className="grid gap-4">
          <PayCard>
            <div data-pay-card="" className="surface flex items-center gap-3.5 rounded-control p-4">
              <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-control bg-glass-strong text-ink-2">
                <Ticket className="size-5" />
              </span>
              <div className="grid min-w-0 flex-1 gap-0.5">
                <p className="text-body font-medium text-ink">{t("pay.plan")}</p>
                <p className="text-small">{t("pay.day")}</p>
              </div>
              <div className="grid justify-items-end gap-0.5 text-right">
                {price ? <p className="text-amount text-ink">≈ {price}</p> : <Skeleton className="h-5 w-14" />}
                <p className="text-small">{t("pay.inTaz")}</p>
              </div>
            </div>
          </PayCard>
          {pass.kind === "gone" && <p className="text-small">{t("pay.gone")}</p>}
          <Button
            size="xl"
            className="h-auto min-h-12 w-full py-3 text-balance whitespace-normal"
            onClick={begin}
            disabled={busy || plan.kind !== "ready"}
            aria-busy={busy}
          >
            {busy ? (
              <>
                <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />
                {t("pay.creating")}
              </>
            ) : (
              <>
                {t("pay.cta")}
                <ArrowRight aria-hidden />
              </>
            )}
          </Button>
          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-control border border-danger/60 px-3 py-2.5 text-body text-danger">
              <AlertCircle className="mt-[3px] size-4 shrink-0" aria-hidden />
              {t("pay.error")}
            </p>
          )}
          <p className="text-small">{t("pay.exact")}</p>
        </div>
      )}

      <div className="grid gap-3">
        <p className="text-label">{t("pay.see")}</p>
        <ol className="grid gap-3">
          {(
            [
              ["status.pass.awaiting", "pay.seeWaiting"],
              ["status.pass.seen", "pay.seeSeen"],
              ["status.pass.youreIn", "pay.seeIn"],
            ] as const
          ).map(([status, body], i) => (
            <li key={status} className="grid grid-cols-[24px_1fr] gap-3">
              <span aria-hidden className="mt-0.5 grid size-6 place-items-center rounded-full border border-stroke-strong text-label font-semibold text-ink-2 tabular-nums">
                {i + 1}
              </span>
              <div className="grid gap-0.5">
                <StatusWord status={status} />
                <p className="text-small">{t(body)}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      <Note icon={<Smartphone />}>{t("pay.phone")}</Note>
    </>
  );
}

/**
 * The step-3 card and the pass page's pay card are one object across the navigation (`pay-card`, §1.5). React
 * pairs this boundary with the pass page's when both commit together; its child's data-pay-card lets
 * view-transitions.css pair it with the skeleton's card when loading.tsx commits first.
 */
function PayCard({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition name="pay-card" share="morph" default="none">
      {children}
    </ViewTransition>
  );
}

/** The status word in the shared vocabulary (common.ts), as plain text: a preview, not a live chip. */
function StatusWord({ status }: { status: "status.pass.awaiting" | "status.pass.seen" | "status.pass.youreIn" }) {
  const tc = useT(common);
  return <p className="text-body font-medium text-ink">{tc(status)}</p>;
}
