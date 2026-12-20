"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { AlertCircle, Check, CheckCircle2, ChevronDown, ChevronLeft, ExternalLink, KeyRound, Settings2, Ticket, Wallet } from "lucide-react";

import { FAUCET_URL } from "@/components/content/links";
import { StatusChip } from "@/components/primitives/status-chip";
import { ERR } from "@/components/start/coins-step";
import { PAID } from "@/components/start/pay-step";
import { currentStep, stepsDone, useStartProgress } from "@/components/start/progress";
import { WALLETS } from "@/components/start/wallet-step";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/api";
import type { PassDTO, PlanDTO } from "@/lib/dto";
import { statusView } from "@/lib/flow/status";
import { formatKzt } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { start } from "@/lib/i18n/start";
import { tgStart } from "@/lib/i18n/tg-start";
import { cn } from "@/lib/utils";
import { checkAddress } from "@/lib/zaddr";
import { useChrome } from "../shell-context";

type View = 1 | 2 | 3 | 4;
const PLAN = "practice";
/** While the practice pass is unpaid and this step is on screen, look again this often. */
const POLL_MS = 10_000;

/**
 * "Get started" inside the Mini App: a wizard, one step per view (wallet, test coins, a practice payment, done).
 * Each view has a title, one line of text, one action and Telegram's bottom button to go on; the explanations sit
 * behind "why" toggles. Progress is the site's /start progress (localStorage), so a step done there is done here.
 * Links open through Telegram (`onOpenLink`) and the Mini App stays underneath; paying happens in the wallet, and
 * this screen notices the payment when the person comes back. We never create a wallet: keys stay in a wallet app.
 */
export function StartScreen({ onOpenLink, onDone }: { onOpenLink: (url: string) => void; onDone: () => void }) {
  const t = useT(tgStart);
  const { progress, update, hydrated } = useStartProgress();
  const done = stepsDone(progress);
  const [picked, setPicked] = useState<View | null>(null);
  const view: View = picked ?? (hydrated ? currentStep(progress) : 1);
  const reduce = useReducedMotion();
  const top = useRef<HTMLDivElement>(null);

  const go = useCallback((v: View) => {
    setPicked(v);
    top.current?.scrollIntoView({ block: "start" });
  }, []);

  // The payment landed while step 3 was open: show the result.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a server-side change (paid) moves the wizard on
    if (view === 3 && done[3]) setPicked(4);
  }, [view, done]);

  const open = (path: string) => onOpenLink(new URL(path, window.location.origin).toString());

  return (
    <div ref={top} className="grid min-w-0 scroll-mt-4 gap-6">
      {view < 4 && (
        <div className="grid gap-2.5">
          <div aria-hidden className="grid grid-cols-3 gap-1.5">
            {([1, 2, 3] as const).map((n) => (
              <span
                key={n}
                className={cn(
                  "h-1 rounded-full bg-stroke-strong transition-colors duration-300",
                  (done[n] || n < view) && "bg-ink",
                  n === view && !done[n] && "bg-ink/50",
                )}
              />
            ))}
          </div>
          <div className="flex min-h-8 items-center justify-between gap-3">
            <p className="text-small text-ink-2" aria-live="polite">
              {t("stepOf", { n: view })}
            </p>
            {view > 1 && (
              <button
                type="button"
                onClick={() => go((view - 1) as View)}
                className="-mr-2 inline-flex min-h-8 items-center gap-0.5 rounded-control px-2 text-small font-medium text-ink-2 hover:text-ink"
              >
                <ChevronLeft aria-hidden className="size-4" />
                {t("prev")}
              </button>
            )}
          </div>
        </div>
      )}

      <motion.div
        key={view}
        initial={reduce ? { opacity: 0 } : { opacity: 0, x: 24 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
        className="grid min-w-0 gap-6"
      >
        {view === 1 && <WalletView open={onOpenLink} onNext={() => (update({ wallet: true }), go(2))} />}
        {view === 2 && (
          <CoinsView
            open={onOpenLink}
            onValid={() => !progress.addressOk && update({ addressOk: true })}
            onNext={() => (update({ coins: true }), go(3))}
          />
        )}
        {view === 3 && (
          <PayView
            token={progress.pass?.token ?? null}
            paid={progress.paid}
            onCreated={(token) => {
              update({ pass: { token } });
              open(`/p/${encodeURIComponent(token)}?from=start`);
            }}
            onOpenPass={(token) => open(`/p/${encodeURIComponent(token)}?from=start`)}
            onPaid={(token, number) => update({ paid: true, pass: { token, number } })}
            onGone={() => update({ pass: null })}
          />
        )}
        {view === 4 && <DoneView onDone={onDone} />}
      </motion.div>
    </div>
  );
}

function Head({ title, lead }: { title: string; lead: string }) {
  return (
    <div className="grid gap-2">
      <h1 className="text-h2 text-balance text-ink">{title}</h1>
      <p className="text-body text-pretty text-ink-2">{lead}</p>
    </div>
  );
}

/** A question that opens to a short answer: the explanations live here, not in the step's main text. */
function Why({ q, children }: { q: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-control border border-stroke px-4 open:pb-3.5">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-body font-medium text-ink [&::-webkit-details-marker]:hidden">
        {q}
        <ChevronDown aria-hidden className="size-4 shrink-0 text-ink-2 transition-transform group-open:rotate-180" />
      </summary>
      <div className="text-small text-pretty text-ink-2">{children}</div>
    </details>
  );
}

function Hint({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2.5 text-small text-pretty text-ink-2 [&>svg]:mt-0.5 [&>svg]:size-3.5 [&>svg]:shrink-0">
      {icon}
      <span>{children}</span>
    </p>
  );
}

function ActionButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-control border border-stroke-strong bg-glass-strong px-4 text-body font-medium text-ink transition-colors hover:bg-glass active:scale-[0.99]"
    >
      {children}
    </button>
  );
}

// ---------- 1. wallet

function WalletView({ open, onNext }: { open: (url: string) => void; onNext: () => void }) {
  const t = useT(tgStart);
  const zingo = WALLETS[0];
  useChrome("start", { main: { text: t("s1.main"), onClick: onNext }, secondary: null });

  return (
    <>
      <Head title={t("s1.title")} lead={t("s1.lead")} />

      <section className="glass grid gap-4 rounded-card p-4">
        <div className="flex items-center gap-3">
          <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-control bg-glass-strong text-ink">
            <Wallet className="size-5" strokeWidth={1.75} />
          </span>
          <div className="grid min-w-0 gap-0.5">
            <p className="text-h3 text-ink">{zingo.name}</p>
            <p className="text-small text-ink-2">{t("s1.platforms")}</p>
          </div>
        </div>
        <ActionButton onClick={() => open(zingo.href)}>
          {t("s1.get")}
          <ExternalLink aria-hidden className="size-4" />
        </ActionButton>
        <p className="flex items-start gap-2.5 rounded-chip bg-glass-strong px-3 py-2.5 text-small text-ink">
          <Settings2 aria-hidden className="mt-0.5 size-3.5 shrink-0 text-ink-2" />
          {t("s1.testnet")}
        </p>
      </section>

      <Hint icon={<KeyRound aria-hidden />}>{t("s1.seed")}</Hint>

      <div className="grid gap-2">
        <Why q={t("s1.whyQ")}>{t("s1.whyA")}</Why>
        <Why q={t("s1.otherQ")}>
          <ul className="grid gap-1">
            {WALLETS.slice(1).map((w) => (
              <li key={w.name}>
                <button
                  type="button"
                  onClick={() => open(w.href)}
                  className="inline-flex min-h-10 items-center gap-1.5 font-medium text-ink underline decoration-stroke-strong underline-offset-4"
                >
                  {w.name}
                  <ExternalLink aria-hidden className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </Why>
      </div>
    </>
  );
}

// ---------- 2. coins

function CoinsView({ open, onValid, onNext }: { open: (url: string) => void; onValid: () => void; onNext: () => void }) {
  const t = useT(tgStart);
  const ts = useT(start);
  const [addr, setAddr] = useState("");
  const check = useMemo(() => (addr.trim() ? checkAddress(addr) : null), [addr]);
  useChrome("start", { main: { text: t("s2.main"), onClick: onNext }, secondary: null });

  useEffect(() => {
    if (check?.ok) onValid();
  }, [check, onValid]);

  return (
    <>
      <Head title={t("s2.title")} lead={t("s2.lead")} />

      <ol className="glass grid gap-4 rounded-card p-4">
        {(["s2.how1", "s2.how2", "s2.how3"] as const).map((k, i) => (
          <li key={k} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
            <span aria-hidden className="grid size-7 place-items-center rounded-full border border-stroke-strong text-small font-semibold text-ink tabular-nums">
              {i + 1}
            </span>
            <span className="pt-0.5 text-body text-pretty text-ink">{t(k)}</span>
          </li>
        ))}
        <li className="list-none">
          <ActionButton onClick={() => open(FAUCET_URL)}>
            {t("s2.faucet")}
            <ExternalLink aria-hidden className="size-4" />
          </ActionButton>
        </li>
      </ol>

      <Why q={t("s2.checkQ")}>
        <label className="grid gap-2">
          <span className="sr-only">{t("s2.checkLabel")}</span>
          <input
            value={addr}
            onChange={(e) => setAddr(e.target.value)}
            placeholder="utest1…"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            aria-label={t("s2.checkLabel")}
            className="min-h-11 w-full rounded-control border border-stroke-strong bg-transparent px-3 font-mono text-small text-ink placeholder:text-ink-3 focus:border-ink focus:outline-none"
          />
        </label>
        {check && (
          <p className={cn("mt-2 flex items-start gap-2", check.ok ? "text-ink" : "text-danger")} aria-live="polite">
            {check.ok ? <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0" /> : <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0" />}
            {check.ok ? ts("coins.ok") : check.reason === "empty" ? null : ts(ERR[check.reason])}
          </p>
        )}
      </Why>
    </>
  );
}

// ---------- 3. a practice payment

function PayView({
  token,
  paid,
  onCreated,
  onOpenPass,
  onPaid,
  onGone,
}: {
  token: string | null;
  paid: boolean;
  onCreated: (token: string) => void;
  onOpenPass: (token: string) => void;
  onPaid: (token: string, number: number) => void;
  onGone: () => void;
}) {
  const t = useT(tgStart);
  const ts = useT(start);
  const [plan, setPlan] = useState<PlanDTO | "missing" | null>(null);
  const [pass, setPass] = useState<PassDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    api
      .plans()
      .then((ps) => alive && setPlan(ps.find((p) => p.slug === PLAN) ?? "missing"))
      .catch(() => alive && setPlan("missing"));
    return () => {
      alive = false;
    };
  }, []);

  const check = useCallback(async () => {
    if (!token) return;
    try {
      const p = await api.getPass(token);
      setPass(p);
      if (PAID.includes(p.status) && !paid) onPaid(token, p.number);
    } catch (e) {
      if (e instanceof ApiError && e.code === "not_found") {
        setPass(null);
        onGone();
      }
    }
  }, [token, paid, onPaid, onGone]);

  // On arrival, when the Mini App comes back to the front (after paying in the wallet), and every 10 s meanwhile.
  useEffect(() => {
    if (!token) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved pass's status once on arrival
    void check();
    const onVisible = () => document.visibilityState === "visible" && void check();
    const id = setInterval(onVisible, POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [token, check]);

  const begin = useCallback(async () => {
    setBusy(true);
    setError(false);
    try {
      const res = await api.createPass(PLAN);
      onCreated(res.token);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }, [onCreated]);

  const ready = plan !== null && plan !== "missing";
  useChrome("start", {
    main: token
      ? { text: t("s3.open"), onClick: () => onOpenPass(token) }
      : { text: t("s3.main"), onClick: () => void begin(), enabled: ready, progress: busy },
    secondary: null,
  });

  const view = pass ? statusView("pass", pass) : null;
  const line = pass ? (view?.key === "seen" ? ts("pay.seen") : view?.key === "partial" ? ts("pay.partial") : ts("pay.notPaid")) : null;

  return (
    <>
      <Head title={t("s3.title")} lead={t("s3.lead")} />

      <section className="glass grid gap-3 rounded-card p-4">
        <div className="flex items-center gap-3">
          <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-control bg-glass-strong text-ink">
            <Ticket className="size-5" strokeWidth={1.75} />
          </span>
          <div className="grid min-w-0 flex-1 gap-0.5">
            <p className="text-body font-medium text-ink">{pass ? ts("pay.number", { n: pass.number }) : t("s3.plan")}</p>
            {plan === null ? (
              <Skeleton className="h-4 w-28" />
            ) : plan === "missing" ? (
              <p className="text-small text-ink-2">{t("s3.unavailable")}</p>
            ) : (
              <p className="text-small text-ink-2">{t("s3.price", { price: formatKzt(plan.price.kzt) })}</p>
            )}
          </div>
          {view && <StatusChip kind="pass" status={view.key} />}
        </div>
        {line && (
          <p className="border-t border-stroke pt-3 text-small text-ink" aria-live="polite">
            {line}
          </p>
        )}
      </section>

      {token && <Hint icon={<Check aria-hidden />}>{t("s3.back")}</Hint>}
      {error && (
        <p role="alert" className="flex items-start gap-2 text-small text-danger">
          <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("s3.error")}
        </p>
      )}

      <Why q={t("s3.whyQ")}>{t("s3.whyA")}</Why>
    </>
  );
}

// ---------- done

function DoneView({ onDone }: { onDone: () => void }) {
  const t = useT(tgStart);
  useChrome("start", { main: { text: t("done.main"), onClick: onDone }, secondary: null });
  return (
    <section className="grid justify-items-center gap-4 pt-8 text-center">
      <span aria-hidden className="grid size-16 place-items-center rounded-full bg-ink text-surface-1">
        <Check className="size-8" strokeWidth={2.25} />
      </span>
      <h1 className="text-h2 text-balance text-ink">{t("done.title")}</h1>
      <p className="max-w-[32ch] text-body text-pretty text-ink-2">{t("done.body")}</p>
    </section>
  );
}
