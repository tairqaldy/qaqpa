"use client";

// /creators "Set up your channel in 5 steps": a guided tour that mirrors the bot's real setup (D2/D3 in
// .loop/final/contract.md). Left: progress, the five steps (the active one open, with its controls). Right (from 1024
// px): a sticky phone that shows the bot's chat for steps 1–4 and the real Mini App creator screen for step 5. Under
// 1024 the phone moves into the active step. The Mini App URL contract is creator-setup/logic.ts miniAppSrc:
// /tg?mock=newcreator&screen=creator&frame=1&price=<kzt>&period=monthly|lifetime (the price and period only change the mock).

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, Compass, Info, Lock, Play, ShieldCheck, Smartphone } from "lucide-react";
import { NAV_FORWARD } from "@/components/flow/page-transition";
import { CopyField } from "@/components/primitives/copy-field";
import { Tenge } from "@/components/primitives/money";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n";
import { content } from "@/lib/i18n/content";
import { cn } from "@/lib/utils";
import { BOT_URL, DOCS } from "./links";
import { OutLink } from "./blocks";
import { DEFAULT_PRICE, type Period, PRICE_PRESETS, SAMPLE_LINK, STEP_COUNT, STEP_KEY, canAdvance, clampStep, parsePrice } from "./creator-setup/logic";
import { SetupPhone } from "./creator-setup/phone";

const STEPS = ["open", "connect", "price", "share", "paid"] as const;

/** Same key and event as components/dashboard/use-admin.ts (SAMPLE_KEY, SAMPLE_EVENT); written out so /creators doesn't load the dashboard's fixtures. */
function enterSample() {
  try {
    window.sessionStorage.setItem("qaqpa:sample", "1");
  } catch {}
  window.dispatchEvent(new Event("qaqpa:sample"));
}

function useWide() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(min-width: 1024px)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => false,
  );
}

export function CreatorSetup() {
  const t = useT(content);
  const id = useId();
  const wide = useWide();
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "light" ? "light" : "dark";

  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [raw, setRaw] = useState(String(DEFAULT_PRICE));
  const [price, setPrice] = useState(DEFAULT_PRICE); // the last valid price: the phone never shows a half-typed one
  const [period, setPeriod] = useState<Period>("monthly");
  const [notice, setNotice] = useState(0);
  const heading = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  const restored = useRef(false); // until the stored step is read, the initial 0 must not overwrite it

  // A reload keeps the step and the choices (this tab only). Read after hydration, in a callback, so server and
  // client first render alike.
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const saved = JSON.parse(window.sessionStorage.getItem(STEP_KEY) ?? "null") as { step?: number; price?: number; period?: string } | null;
        const n = clampStep(Number(saved?.step));
        if (n > 0) {
          setStep(n);
          setReached(n);
        }
        if (typeof saved?.price === "number" && parsePrice(String(saved.price)) !== null) {
          setPrice(saved.price);
          setRaw(String(saved.price));
        }
        if (saved?.period === "lifetime") setPeriod("lifetime");
      } catch {}
      restored.current = true;
    }, 0);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => {
    if (restored.current) {
      try {
        window.sessionStorage.setItem(STEP_KEY, JSON.stringify({ step, price, period }));
      } catch {}
    }
  }, [step, price, period]);
  useEffect(() => {
    if (moved.current) heading.current?.focus({ preventScroll: true });
  }, [step]);

  const go = useCallback((n: number) => {
    moved.current = true;
    const s = clampStep(n);
    setStep(s);
    setReached((r) => Math.max(r, s));
  }, []);

  const parsed = parsePrice(raw);
  const priceValid = parsed !== null;
  const setRawPrice = (v: string) => {
    setRaw(v);
    const p = parsePrice(v);
    if (p !== null) setPrice(p);
  };
  const title = t(`creators.setup.steps.${STEPS[step]}.title`);
  const phone = <SetupPhone step={step} price={price} period={period} theme={theme} notice={notice} ariaLabel={t("creators.setup.chat.phoneAria", { n: step + 1, title })} />;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-start lg:gap-14">
      <div className="grid gap-6">
        <div className="grid gap-2.5">
          <div className="flex gap-1.5" aria-hidden>
            {STEPS.map((k, i) => (
              <span key={k} className={cn("h-1.5 flex-1 rounded-full transition-colors duration-(--dur-ui)", i <= step ? "bg-ink" : "bg-stroke-strong")} />
            ))}
          </div>
          <p className="text-label">{t("creators.setup.progress", { n: step + 1, total: STEP_COUNT })}</p>
          <p className="sr-only" aria-live="polite">
            {t("creators.setup.progress", { n: step + 1, total: STEP_COUNT })}: {title}
          </p>
        </div>

        <ol aria-label={t("creators.setup.stepsLabel")} className="grid gap-2.5">
          {STEPS.map((k, i) => {
            const active = i === step;
            const done = i < reached;
            const open = active;
            const panel = `${id}-panel-${i}`;
            return (
              <li key={k} className={cn("surface overflow-hidden", !active && "bg-transparent")}>
                <h3 className="text-h3">
                  <button
                    ref={active ? heading : undefined}
                    type="button"
                    aria-current={active ? "step" : undefined}
                    aria-expanded={open}
                    aria-controls={panel}
                    disabled={i > reached}
                    onClick={() => go(i)}
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-glass disabled:cursor-default disabled:opacity-55 disabled:hover:bg-transparent sm:px-5"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "grid size-8 shrink-0 place-items-center rounded-full border text-small font-medium tabular-nums",
                        active ? "border-ink bg-ink text-ink-inverse" : done ? "border-ink text-ink" : "border-stroke-strong text-ink-2",
                      )}
                    >
                      {done && !active ? <Check className="size-4" /> : i + 1}
                    </span>
                    <span className={active ? "text-ink" : "text-ink-2"}>{t(`creators.setup.steps.${k}.title`)}</span>
                    {done && !active && <span className="sr-only">({t("creators.setup.doneMark")})</span>}
                  </button>
                </h3>
                {open && (
                  <div id={panel} className="grid gap-5 px-4 pb-5 sm:px-5">
                    <p className="text-body text-ink-2 prose-width">{t(`creators.setup.steps.${k}.body`)}</p>
                    {k === "open" && <OpenStep />}
                    {k === "connect" && <ConnectStep />}
                    {k === "price" && (
                      <PriceStep raw={raw} setRaw={setRawPrice} price={price} priceValid={priceValid} period={period} setPeriod={setPeriod} />
                    )}
                    {k === "share" && (
                      <div className="grid gap-3">
                        <CopyField label={t("creators.setup.share.label")} value={SAMPLE_LINK} kind="text" />
                        <p className="text-small">{t("creators.setup.share.note")}</p>
                      </div>
                    )}
                    {k === "paid" && <PaidStep onPlay={() => setNotice((n) => n + 1)} played={notice > 0} />}
                    {!wide && <div className="py-1">{phone}</div>}
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="secondary" disabled={step === 0} onClick={() => go(step - 1)}>
                        <ArrowLeft aria-hidden /> {t("creators.setup.back")}
                      </Button>
                      {step < STEP_COUNT - 1 && (
                        <Button type="button" disabled={!canAdvance(step, priceValid)} onClick={() => go(step + 1)}>
                          {t("creators.setup.next")} <ArrowRight aria-hidden />
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      {wide && <div className="sticky top-20 pb-4">{phone}</div>}
    </div>
  );
}

function OpenStep() {
  const t = useT(content);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <a href={BOT_URL} target="_blank" rel="noopener noreferrer">
            {t("creators.setup.open.bot")} <ArrowUpRight aria-hidden />
          </a>
        </Button>
      </div>
      <p className="flex items-start gap-2.5 text-small prose-width">
        <Info className="mt-[2px] size-4 shrink-0" aria-hidden />
        <span>
          {t("creators.setup.open.note")} <OutLink href={DOCS.deploy}>{t("creators.setup.open.deploy")}</OutLink>
        </span>
      </p>
    </div>
  );
}

function ConnectStep() {
  const t = useT(content);
  return (
    <ul className="grid gap-2.5 text-body prose-width">
      <li className="flex items-start gap-2.5">
        <ShieldCheck className="mt-[3px] size-4 shrink-0" aria-hidden />
        <span>{t("creators.setup.connect.rights")}</span>
      </li>
      <li className="flex items-start gap-2.5">
        <Lock className="mt-[3px] size-4 shrink-0" aria-hidden />
        <span>{t("creators.setup.connect.private")}</span>
      </li>
    </ul>
  );
}

function PriceStep({ raw, setRaw, price, priceValid, period, setPeriod }: { raw: string; setRaw: (v: string) => void; price: number; priceValid: boolean; period: Period; setPeriod: (p: Period) => void }) {
  const t = useT(content);
  const id = useId();
  const parsed = parsePrice(raw);
  const bad = raw.trim() !== "" && !priceValid;
  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        <p className="text-label" id={`${id}-label`}>{t("creators.setup.price.label")}</p>
        <div role="group" aria-labelledby={`${id}-label`} className="flex flex-wrap gap-2">
          {PRICE_PRESETS.map((p) => (
            <Button key={p} type="button" variant={parsed === p ? "primary" : "secondary"} aria-pressed={parsed === p} onClick={() => setRaw(String(p))}>
              <Tenge kzt={p} />
            </Button>
          ))}
        </div>
      </div>
      <div className="grid max-w-xs gap-2">
        <label htmlFor={`${id}-other`} className="text-label">{t("creators.setup.price.other")}</label>
        <Input
          id={`${id}-other`}
          inputMode="numeric"
          autoComplete="off"
          value={raw}
          aria-invalid={bad || undefined}
          aria-describedby={`${id}-hint${bad ? ` ${id}-err` : ""}`}
          onChange={(e) => setRaw(e.target.value)}
        />
        <p id={`${id}-hint`} className="text-small">{t("creators.setup.price.hint")}</p>
        <FieldError id={`${id}-err`}>{bad ? t("creators.setup.price.bad") : undefined}</FieldError>
      </div>
      <div className="grid gap-2">
        <p className="text-label" id={`${id}-period`}>{t("creators.setup.price.period")}</p>
        <div role="group" aria-labelledby={`${id}-period`} className="flex flex-wrap gap-2">
          {(["monthly", "lifetime"] as const).map((p) => (
            <Button key={p} type="button" variant={period === p ? "primary" : "secondary"} aria-pressed={period === p} onClick={() => setPeriod(p)}>
              {t(`creators.setup.price.${p}`)}
            </Button>
          ))}
        </div>
      </div>
      <div className="grid gap-1 border-t border-stroke pt-4">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <Tenge kzt={price} className="text-amount-xl" />
          <span className="text-body text-ink-2">{t(period === "lifetime" ? "creators.setup.chat.periodLifetime" : "creators.setup.chat.periodMonthly")}</span>
        </div>
        <p className="text-small">{t("creators.setup.price.zec")}</p>
      </div>
    </div>
  );
}

function PaidStep({ onPlay, played }: { onPlay: () => void; played: boolean }) {
  const t = useT(content);
  return (
    <div className="grid gap-5">
      <ol className="grid gap-2.5">
        {(["flow1", "flow2", "flow3"] as const).map((k, i) => (
          <li key={k} className="flex items-start gap-3 text-body prose-width">
            <span aria-hidden className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border border-stroke-strong text-small tabular-nums">
              {i + 1}
            </span>
            <span>{t(`creators.setup.paid.${k}`)}</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" onClick={onPlay}>
          <Play aria-hidden /> {t(played ? "creators.setup.paid.again" : "creators.setup.paid.play")}
        </Button>
      </div>
      <div className="grid gap-2 border-t border-stroke pt-4 sm:flex sm:flex-wrap">
        <Button asChild>
          <Link href="/dashboard" transitionTypes={NAV_FORWARD} onClick={enterSample}>
            <Compass aria-hidden /> {t("creators.setup.paid.sample")}
          </Link>
        </Button>
        <Button asChild variant="secondary">
          <a href="/tg?mock=creator" target="_blank" rel="noopener noreferrer">
            <Smartphone aria-hidden /> {t("creators.setup.paid.miniapp")} <ArrowUpRight aria-hidden />
          </a>
        </Button>
        <Button asChild variant="secondary">
          <a href={DOCS.deploy} target="_blank" rel="noopener noreferrer">
            {t("creators.setup.paid.deploy")} <ArrowUpRight aria-hidden />
          </a>
        </Button>
      </div>
    </div>
  );
}
