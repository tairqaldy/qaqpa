"use client";

// The pass page, its pure half (flow spec §3.3, §3.5, §3.6, §3.8, D4, D5, D9, X5; job P6). Props in, UI out:
// the data shell (pass-page.tsx) fetches, polls and posts; the previews (/styleguide/flow/pass/*) pass fixtures.
//
//   coin (88 / 112, centred) · 16 · head: "Pass #1042" · 4 · plan title (h1) · 12 · status chip
//   · 24 · [coach mark · 16, ?from=start] · state card · [16 · What just happened, ?from=start]
//   · [16 · the transparent-payment line, once, while the pass gives access] · [16 · Demo controls, demo mode only]
//   · 16 · WatchLine (while polling) · [12 · the no-wallet line, testnet pay card] · [8 · the §3.13 late-rate line]
//   · 32 · payments · 32 · facts
//   · 24 · who-sees pill · 32 · questions · 48 · Delete my data
// Column: the shell's 560 px pay column; side padding 16 / 24, top 24 / 48, bottom 96 (the shell gives
// 16 / 20 / 56 and this adds the rest).
//
// State (lib/flow/pass-view.ts derivePass): `memory` is the device memory as it was before the latest write
// (D14), so a change watched live and the reload after the wallet hand-off both play the moment. The screen
// keeps only UI state of its own: which moment has played, the renew tray, the forget tray and the done face.
//
// Motion (§1.3; every one has a reduced-motion fallback):
//   load      the coin fades in (320); the head and the card rise (y 8 → 0, 320, 40 ms apart). Arriving from
//             /start (?from=start) the pay card is the `pay-card` morph target instead, so it doesn't rise.
//   fold      §3.6: the pay (or partial) card leaves the flow at once (AnimatePresence popLayout) and closes:
//             height and opacity to 0 in 320 ms. Its amount moves into the status card on layoutId
//             "pass-amount" (56 → 17 px, 320 ms) while that card's content rises from 120 ms; everything below
//             slides up on `layout` in the same 320 ms. Reduced: the pay card goes, the status card fades in
//             150 ms, no layoutId.
//   paused    a quote answered 409 (PLAN_PAUSED: the channel no longer sells passes). A pay or partial card folds
//             away like a paid one, QR, address, wallet button, period control and price hold with it, and the
//             "no longer sells passes" line takes its place (no Demo controls, no no-wallet line; the WatchLine only
//             for a payment already on the network). The server refuses new quotes only: money sent to the old
//             address still lands, so the page stops offering it. On a member card the line takes Renew's place once
//             the renew tray has gone (useAfterClose). Latched for the page view.
//   moment    §3.8: the coin opens (Coin.setState("confirmed"): faces on, gate on the spring, 640), the card
//             crossfades (180) while the column below re-flows on `layout` (320), and YoureIn rises its title,
//             body, button (then focus) and facts at 200 / 320 / 520 / 640. When it ends, markGatePlayed().
//             A renewal from grace or expired plays the coin's part only. Reduced: the open-gate still, one
//             150 ms crossfade, focus still moves.
//   in view  a pay or partial card that turns seen or You're in while the state card is off screen (a reader who
//             scrolled down to "Simulate payment", or to the questions) scrolls the screen's top back into view
//             (smooth; reduced motion: at once), so the fold, the coin and the moment play where they are seen.
// One live canvas at most (D4): the chrome gate coin. Expired and the done face show the closed still.

import { useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, ViewTransition, type ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, LayoutGroup, motion, MotionConfigContext, useReducedMotionConfig, type Transition } from "motion/react";
import { Coin } from "@/components/coin/coin";
import { usePrefersReducedMotion } from "@/components/coin/use-coin-env";
import { NAV_FORWARD } from "@/components/flow/page-transition";
import { StatusChip } from "@/components/primitives/status-chip";
import { TxidChip } from "@/components/primitives/txid-chip";
import { WatchLine } from "@/components/primitives/watch-line";
import { WhoSees } from "@/components/primitives/who-sees";
import { ArrowRight } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { ApiError } from "@/lib/api";
import type { PassDTO } from "@/lib/dto";
import type { CoinHandle } from "@/lib/coin/coin";
import { markGatePlayed, type PassMemory } from "@/lib/flow/pass-memory";
import { derivePass, heldByTelegram, requestErrorOf, type PassCard as PassCardKind, type PassCoin } from "@/lib/flow/pass-view";
import type { PassStatusKey } from "@/lib/flow/status";
import { defineDict, useT } from "@/lib/i18n";
import { passPay } from "@/lib/i18n/flow/pass-pay";
import { passStatus } from "@/lib/i18n/flow/pass-status";
import { states } from "@/lib/i18n/flow/states";
import { cn } from "@/lib/utils";
import { Coach } from "./parts/coach";
import { DemoPay, PAYABLE } from "./parts/demo-pay";
import { DataDeleted, DeleteMyData } from "./parts/forget";
import { MemberCard } from "./parts/member-card";
import { focusIfLost, useAfterClose } from "./parts/after-close";
import { PausedNotice, TransparentNotice, type QuoteFailure } from "./parts/notices";
import { PartialCard } from "./parts/partial-card";
import { PassFacts } from "./parts/pass-facts";
import { PayCard } from "./parts/pay-card";
import { LateRateNote, Payments } from "./parts/payments";
import { RenewTray } from "./parts/renew-tray";
import { headerBottom, scrollUnderHeader } from "./parts/scroll";
import { SeenCard } from "./parts/seen-card";
import { WhatHappened } from "./parts/what-happened";
import { YoureIn } from "./parts/youre-in";

const EASE = [0.2, 0.8, 0.2, 1] as const;
/** §1.3: 320 enter, fold and shared element; 180 state change; 150 the reduced-motion crossfade. */
const ENTER_S = 0.32;
const STATE_S = 0.18;
const REDUCED_S = 0.15;
/** Page load: the card rises 40 ms after the head (§3.4 motion). */
const STAGGER_S = 0.04;
/** The pass amount's shared-layout id: the pay card's AmountHero → the seen card's amount (§3.6). */
export const PASS_AMOUNT_ID = "pass-amount";
/** A renewal from grace or expired plays the coin's part of the moment; it ends with the YoureIn timeline. */
const RENEW_MOMENT_MS = 960;
const REDUCED_MOMENT_MS = 150;
/** §3.16: What just happened unfolds 640 ms after the facts rise (640), so 1280 ms into the moment. */
const HAPPENED_AT_MS = 1280;
/** §3.12 item 3: polling runs while the renew tray is open and for 15 minutes after it closes. */
export const RENEW_WATCH_MS = 15 * 60_000;
/**
 * A pass the team paid on 19 Dec (README "What works now", docs/verify.md: pass 1001, 0.00641309 TAZ). The no-wallet
 * line shows it so someone without a testnet wallet can still open a real shielded payment in the explorer.
 */
const LIVE_PASS_TXID = "67a413540168fa384dc09073f2b585045855fbeb20a7bce9c5d2e5e36c79ae30";
/** The state card counts as seen when its top shows with this much of the window under it (the "in view" motion). */
const IN_VIEW_ROOM = 200;
/** Coin box (§3.3): 88 px on phones, 112 from 768. */
const COIN_BOX = "size-[88px] md:size-[112px]";
/**
 * The open gate's light reaches the canvas edge and shows its square on the dark theme. The coin fills 80% of
 * the box (the open halves about 86%), so a round mask fading from 88% to 100% of the half-side hides the square
 * and never touches the coin.
 */
const COIN_MASK = "[mask-image:radial-gradient(closest-side,#000_88%,transparent)]";

/** Words only this screen uses: the head label and the five questions (§3.3 "help"). EN, RU and KK complete. */
const screenCopy = defineDict({
  en: {
    head: { label: "Pass #{number}" },
    help: {
      title: "Questions",
      tazQ: "How do I get TAZ?",
      tazA: "TAZ are free test coins with no value. Install a testnet wallet (Zingo, Zkool or Vizor), copy its Unified Address and ask the faucet for coins. The guide shows each step.",
      guide: "Open the guide",
      walletQ: "Which wallet can pay?",
      walletA: "Any Zcash wallet that opens a payment link or scans a QR code. Pay from its shielded balance: then the chain doesn't show who paid or how much.",
      holdQ: "What if the price hold runs out?",
      holdA: "Nothing is lost. The page shows a fresh amount for the next 30 minutes. A payment that arrives after the hold is valued at that day's rate; if it falls short, the page shows what's left to pay.",
      amountQ: "What if I send too little or too much?",
      amountA: "A short payment is kept as credit in tenge: pay the rest to the same address and the pass starts. Anything above the price is kept as credit in tenge for your next period.",
      accountQ: "Why is there no account?",
      accountA: "This page's link is your pass: no sign-up, email or card. Telegram already knows which account asked to join, and the bot lets that account in once the payment arrives. Keep the link to check or renew the pass.",
      seesQ: "What does the channel's owner see?",
      seesA: "The pass number, the amount, when it was paid and your Telegram account, because it asked to join. Not your wallet, its balance or your other payments: a shielded payment does not show who sent it.",
    },
  },
  ru: {
    head: { label: "Пропуск №{number}" },
    help: {
      title: "Вопросы",
      tazQ: "Где взять TAZ?",
      tazA: "TAZ — бесплатные тестовые монеты без ценности. Установите кошелёк для тестовой сети (Zingo, Zkool или Vizor), скопируйте его Unified Address и запросите монеты в кране. Гид покажет каждый шаг.",
      guide: "Открыть гид",
      walletQ: "Каким кошельком платить?",
      walletA: "Любым кошельком Zcash, который открывает платёжные ссылки или сканирует QR-код. Платите с экранированного баланса: тогда блокчейн не показывает, кто заплатил и сколько.",
      holdQ: "Что, если время фиксированной цены истечёт?",
      holdA: "Ничего не пропадёт. Страница покажет новую сумму на следующие 30 минут. Платёж после окончания фиксированной цены считается по курсу своего дня; если его не хватит, страница покажет, сколько осталось доплатить.",
      amountQ: "Что, если я отправлю меньше или больше?",
      amountA: "Неполная оплата хранится как кредит в тенге: доплатите на тот же адрес, и пропуск начнёт действовать. Всё сверх цены хранится как кредит в тенге на следующий период.",
      accountQ: "Почему нет аккаунта?",
      accountA: "Ссылка на\u00A0эту страницу и\u00A0есть ваш пропуск: без регистрации, почты и\u00A0карты. Telegram уже знает, какой аккаунт попросился в\u00A0канал, и\u00A0бот впустит его, когда придёт оплата. Сохраните ссылку, чтобы проверить или продлить пропуск.",
      seesQ: "Что видит владелец канала?",
      seesA: "Номер пропуска, сумму, время оплаты и\u00A0ваш аккаунт Telegram, потому что он попросился в\u00A0канал. Ваш кошелёк, его баланс и\u00A0другие платежи он не\u00A0видит: экранированный платёж не\u00A0показывает, кто его отправил.",
    },
  },
  kk: {
    head: { label: "Рұқсатнама №{number}" },
    help: {
      title: "Сұрақтар",
      tazQ: "TAZ-ды қайдан алуға болады?",
      tazA: "TAZ — құны жоқ тегін тестілік монеталар. Тестілік желіге арналған әмиянды орнатыңыз (Zingo, Zkool немесе Vizor), оның Unified Address мекенжайын көшіріп, крантан монета сұраңыз. Нұсқаулық әр қадамды көрсетеді.",
      guide: "Нұсқаулықты ашу",
      walletQ: "Қай әмиянмен төлеуге болады?",
      walletA: "Төлем сілтемесін ашатын немесе QR кодты оқитын кез келген Zcash әмияны. Экрандалған баланстан төлеңіз: сонда блокчейн кім төлегенін және қанша төлегенін көрсетпейді.",
      holdQ: "Бекітілген баға уақыты өтіп кетсе ше?",
      holdA: "Ештеңе жоғалмайды. Бет келесі 30 минутқа жаңа соманы көрсетеді. Бекітілген баға уақыты өткен соң келген төлем сол күнгі бағам бойынша есептеледі; жетпей қалса, бет қанша төлеу керегін көрсетеді.",
      amountQ: "Аз немесе артық жіберсем ше?",
      amountA: "Жетпей қалған төлем теңгемен кредит ретінде сақталады: қалғанын сол мекенжайға төлесеңіз, рұқсатнама іске қосылады. Бағадан артық сома келесі кезеңге теңгемен кредит ретінде сақталады.",
      accountQ: "Неге аккаунт жоқ?",
      accountA: "Осы беттің сілтемесі — сіздің рұқсатнамаңыз: тіркелусіз, поштасыз және картасыз. Telegram арнаға қай аккаунт сұранғанын біледі, төлем келгенде бот сол аккаунтты кіргізеді. Рұқсатнаманы тексеру немесе ұзарту үшін сілтемені сақтаңыз.",
      seesQ: "Арна иесі не көреді?",
      seesA: "Рұқсатнама нөмірін, соманы, төлем уақытын және Telegram аккаунтыңызды, өйткені ол арнаға сұранды. Әмияныңызды, оның балансын және басқа төлемдеріңізді көрмейді: экрандалған төлем кім жібергенін көрсетпейді.",
    },
  },
});

export interface PassScreenProps {
  pass: PassDTO;
  /** The device memory as it was before the latest write (D14, §3.2); null on a first visit or without storage. */
  memory: PassMemory | null;
  /** The clock (ms) the view model and every clock word use. The shell ticks it; previews freeze it. */
  now: number;
  /** ?from: "start" shows the coach marks and What just happened (§3.16). */
  from?: string | null;
  /** The chain tip for the WatchLine until its own /api/health poll answers (or always, with pollHealth false). */
  height: number | null;
  /** Let the WatchLine poll /api/health every 15 s (default). Fixtures pass false. */
  pollHealth?: boolean;
  /** The pass poll is failing: the WatchLine says "Connection lost. Retrying…" (§3.1 backoff). */
  offline?: boolean;
  /**
   * POST quote {periods} (a period pick, the price hold at 0:00, the renew tray). The shell replaces pass.quote
   * with the answer; the promise settles when it has. Without it (previews) the current quote stays.
   */
  onQuote?: (periods: number) => Promise<unknown>;
  /** POST forget: resolve on 204, reject with the ApiError otherwise (§3.17). */
  onForget?: () => Promise<void>;
  /** After a 204 the page shows the done face: stop polling. */
  onDeleted?: () => void;
  /** The view's poll flag (§3.1): poll every 3 s while true. Called on mount and on every change. */
  onPollChange?: (poll: boolean) => void;
  /** The You're in or renewal moment ended; markGatePlayed() has already run. The shell may update `memory`. */
  onGatePlayed?: () => void;
  /**
   * Demo mode only (`pass.demo`): post a simulated payment (1 = in full, 0.5 = half) and resolve once the pass has
   * been read again. The Demo controls card shows while the pass waits for money (README "Judge quick start").
   */
  onSimulate?: (fraction: number) => Promise<void>;
  /** Offer "Simulate underpayment" too (the demo server takes an amount; the mock server and the previews a fraction). */
  demoUnderpay?: boolean;
  /** Show the Demo controls (default: `pass.demo`, the server's own flag; the mock server sets it too). */
  demo?: boolean;
  /** Fixtures: open the renew tray (active-renew-tray) or the forget tray (forget-confirm*) on mount. */
  initialRenewOpen?: boolean;
  initialForgetOpen?: boolean;
  /** Fixtures: start on the done face of Delete my data (deleted). */
  initialDeleted?: boolean;
  /** Fixtures (?paused=1): the plan no longer sells passes, as after a quote answered 409. */
  initialPaused?: boolean;
  className?: string;
}

/** The moment the screen is playing or has played: which change it belongs to, and when it started. */
interface Moment {
  sig: string;
  kind: "in" | "renew";
  at: number;
  done: boolean;
}

export function PassScreen({
  pass,
  memory,
  now,
  from = null,
  height,
  pollHealth = true,
  offline = false,
  onQuote,
  onForget,
  onDeleted,
  onPollChange,
  onGatePlayed,
  onSimulate,
  demoUnderpay = false,
  demo,
  initialRenewOpen = false,
  initialForgetOpen = false,
  initialDeleted = false,
  initialPaused = false,
  className,
}: PassScreenProps) {
  const reduced = useReducedMotionConfig() === true;
  const fromStart = from === "start";

  // ---- the renew tray, and the 15 minutes of watching after it closes (§3.12)
  const [renewOpen, setRenewOpen] = useState(initialRenewOpen);
  const [renewClosedAt, setRenewClosedAt] = useState<number | null>(null);
  const watching = renewOpen || (renewClosedAt !== null && now - renewClosedAt < RENEW_WATCH_MS);

  // ---- the moment (§3.8, §3.12 item 5). Keyed by the change it belongs to, so it plays once per change.
  const [moment, setMoment] = useState<Moment | null>(null);
  const justInAt = moment?.kind === "in" ? moment.at : undefined;
  const view = derivePass(pass, memory, now, { justInAt, watching });
  const sig = view.playGate ? `${memory?.last ?? "-"}>${pass.status}@${pass.expiresAt ?? "-"}` : null;
  if (sig !== null && moment?.sig !== sig) {
    // A new change to play (also the first render: the card and the coin mount already playing).
    setMoment({ sig, kind: view.key === "youreIn" ? "in" : "renew", at: now, done: false });
  }
  // Once started, a moment runs to its end even if the memory moves on under it (a later poll's write).
  const playing = moment !== null && !moment.done;

  const endMoment = useCallback(() => setMoment((m) => (m && !m.done ? { ...m, done: true } : m)), []);
  // When a moment ends: gate = 1 on this device (a reload shows the settled card), then tell the shell.
  const gatePlayedRef = useRef(onGatePlayed);
  useEffect(() => {
    gatePlayedRef.current = onGatePlayed;
  });
  const reportedSig = useRef<string | null>(null);
  useEffect(() => {
    if (!moment?.done || reportedSig.current === moment.sig) return;
    reportedSig.current = moment.sig;
    markGatePlayed(pass.number);
    gatePlayedRef.current?.();
  }, [moment, pass.number]);

  // A renewal moment has no You're in card to time it: the coin opens, then it ends.
  const renewPlaying = playing && moment?.kind === "renew";
  useEffect(() => {
    if (!renewPlaying) return;
    const id = setTimeout(endMoment, reduced ? REDUCED_MOMENT_MS : RENEW_MOMENT_MS);
    return () => clearTimeout(id);
  }, [renewPlaying, reduced, endMoment]);

  // ---- polling: the shell asks the view (§3.1)
  const pollRef = useRef(onPollChange);
  useEffect(() => {
    pollRef.current = onPollChange;
  });
  useEffect(() => {
    pollRef.current?.(view.poll);
  }, [view.poll]);

  // ---- quotes (§3.4 period control and price hold, §3.12 the renew tray's first quote)
  const [quoting, setQuoting] = useState(false);
  const [renewQuoted, setRenewQuoted] = useState(false);
  // A quote answered 409: the plan no longer sells passes (PLAN_PAUSED). Latched for this page view: no more asks.
  const [paused, setPaused] = useState(initialPaused);
  // The keyboard was in the state card when that quote was asked (the period control): the paused line takes it.
  const [pausedFocus, setPausedFocus] = useState(false);
  // Any other failed quote (429, 500, no connection): the old quote stays, and a line under the period control (the
  // pay card's, the renew tray's) says why, until a quote lands. `n` counts failures, so each one is announced.
  const [quoteError, setQuoteError] = useState<QuoteFailure | null>(null);
  const ask = useCallback(
    async (periods: number, renew: boolean) => {
      if (!onQuote || paused) {
        if (renew) setRenewQuoted(true);
        return;
      }
      setQuoting(true);
      // Read before the period control disables itself for the wait (it then gives focus up).
      const inCard = document.activeElement?.closest("[data-frame]") != null;
      try {
        await onQuote(periods);
        setQuoteError(null);
      } catch (e) {
        // 409 (the only conflict a quote answers): the plan is paused, so say so and stop asking.
        if (e instanceof ApiError && (e.status === 409 || e.code === "conflict")) {
          setPausedFocus(inCard);
          setPaused(true);
          setQuoteError(null);
        } else {
          // Otherwise the old quote stays; the period control goes back to it (PayCard follows the quote), and the
          // line under it says why.
          setQuoteError((prev) => ({ kind: requestErrorOf(e), n: (prev?.n ?? 0) + 1 }));
        }
      } finally {
        setQuoting(false);
        // A failed first quote shows the pass's current one rather than a skeleton that never ends.
        if (renew) setRenewQuoted(true);
      }
    },
    [onQuote, paused],
  );
  const onPeriods = useCallback((n: number) => void ask(n, false), [ask]);
  const onQuoteExpire = useCallback(() => void ask(pass.quote.periods, false), [ask, pass.quote.periods]);
  const onRenewQuote = useCallback((n: number) => void ask(n, true), [ask]);
  const onRenewOpenChange = useCallback(
    (open: boolean) => {
      setRenewOpen(open);
      if (open) {
        setRenewQuoted(!onQuote);
        setRenewClosedAt(null);
        // An earlier failure belongs to an earlier ask: the tray's own first quote decides its line.
        setQuoteError(null);
      } else setRenewClosedAt(now);
    },
    [now, onQuote],
  );

  // Renew gives way to the paused line only once the renew tray (where the 409 showed) has gone.
  const renewSettled = useAfterClose(renewOpen);

  // ---- Delete my data (§3.17): the done face replaces the column
  const [deleted, setDeleted] = useState(initialDeleted);
  const deletedRef = useRef(onDeleted);
  useEffect(() => {
    deletedRef.current = onDeleted;
  });
  const onDataDeleted = useCallback(() => {
    setDeleted(true);
    deletedRef.current?.();
  }, []);

  // ---- the state card's history: the first card rises with the page; a later one is a change (its entry plays)
  const [cards, setCards] = useState({ first: view.card, current: view.card, changed: false });
  if (cards.current !== view.card) setCards({ ...cards, current: view.card, changed: true });
  const morphIn = from !== null && cards.first === "pay";

  // A pay or partial card on a paused plan: the paused line in its place (see "paused" above).
  const payPaused = paused && FOLDS.has(view.card);
  const card: ScreenCard = payPaused ? "paused" : view.card;

  // ---- the moment in view: money that lands while the state card is off screen brings the screen's top back
  const rootRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const shownCard = useRef<ScreenCard>(card);
  useEffect(() => {
    const was = shownCard.current;
    shownCard.current = card;
    if (was === card || renewOpen || !(card === "seen" || card === "in") || !(FOLDS.has(was) || was === "seen")) return;
    const box = cardRef.current?.getBoundingClientRect();
    const root = rootRef.current?.getBoundingClientRect();
    if (!box || !root) return;
    // Its top under the sticky header with room below it: the reader is already looking at it.
    if (box.top >= headerBottom() && box.top <= window.innerHeight - IN_VIEW_ROOM) return;
    return scrollUnderHeader(root.top, reduced);
  }, [card, renewOpen, reduced]);

  // The tray gives focus back to the button that opened it. A renewal from grace or expired replaces that card (and
  // its Renew) while the tray is open, so once the tray has gone the keyboard would be left on <body>: it goes to the
  // new card's Renew instead (else its first control). A tray closed over the same card keeps Radix's return.
  const renewClosing = useRef(false);
  useEffect(() => {
    if (renewOpen) renewClosing.current = true;
    else if (renewSettled && renewClosing.current) {
      renewClosing.current = false;
      const box = cardRef.current;
      focusIfLost(box?.querySelector<HTMLElement>("button[aria-haspopup=dialog]") ?? box?.querySelector<HTMLElement>("a[href], button:not(:disabled)") ?? null);
    }
  }, [renewOpen, renewSettled]);

  if (deleted) {
    return (
      <div data-screen="pass" data-deleted="" className={cn("grid min-w-0 pt-1 pb-10 md:px-2 md:pt-7", className)}>
        <CoinSlot coin="still" playing={false} reduced={reduced} />
        <DataDeleted coin={false} focus={!initialDeleted} className="mt-4" />
      </div>
    );
  }

  const coinState: PassCoin = view.coin;
  const after = view.card === "in" || view.card === "member";
  const moneyMoving = view.key === "seen" || view.pending0;
  const showWatch = view.poll && !renewOpen && (!payPaused || moneyMoving);
  // The seen card draws its own 0-of-1 ring, so under it the line keeps watching the chain (the block number rolls
  // as blocks arrive) instead of drawing a second ring. A renewal in flight on an active pass has no seen card:
  // there the line shows the ring.
  // §3.5: while money is on the network the line says so ("Seen on the network · 0 of 1 block, about 1 min"), under
  // the seen card too; otherwise it watches the chain and rolls the block number.
  const watchState = offline ? "offline" : view.key === "seen" || view.pending0 ? "seen" : "waiting";
  // Demo mode: the Telegram buttons can't open the in-process fake bot, and the page can pay from the demo wallet.
  const demoServer = demo ?? pass.demo === true;
  const simulate = demoServer ? onSimulate : undefined;
  // Hidden while money is on the network too (a payment seen at 0 confirmations): another one would only overpay.
  const demoPay = simulate !== undefined && PAYABLE.has(pass.status) && !payPaused && !moneyMoving;
  const accessOpen = pass.status === "active" || pass.status === "grace";
  const transparentPaid = accessOpen && pass.payments.some((p) => p.transparent === true);
  const noWallet = pass.testnet && card === "pay";

  return (
    <LayoutGroup id="pass-screen">
      <div
        ref={rootRef}
        data-screen="pass"
        data-key={view.key}
        data-card={card}
        data-moment={playing ? "play" : moment?.done ? "done" : "none"}
        className={cn("grid min-w-0 pt-1 pb-10 md:px-2 md:pt-7", className)}
      >
        <CoinSlot coin={coinState} playing={playing} reduced={reduced} />

        <Head pass={pass} keyName={view.key} reduced={reduced} />

        {fromStart && (
          <Rise delay={STAGGER_S} reduced={reduced} className="mt-6">
            <Coach state={view.key} />
          </Rise>
        )}

        <Rise ref={cardRef} delay={STAGGER_S} reduced={reduced} skip={morphIn} className={cn("relative grid min-w-0", fromStart ? "mt-4" : "mt-6")}>
          <AnimatePresence mode="popLayout" initial={false}>
            <CardFrame key={card} card={card} reduced={reduced}>
              <StateCard
                card={card}
                entering={cards.changed}
                pass={pass}
                view={view}
                now={now}
                quoting={quoting}
                playing={playing}
                reduced={reduced}
                onPeriods={onPeriods}
                onQuoteExpire={onQuoteExpire}
                quoteError={quoteError}
                onRenew={() => onRenewOpenChange(true)}
                renewPaused={paused && renewSettled ? (renewClosedAt !== null ? "focus" : "line") : null}
                pausedFocus={pausedFocus}
                onMomentEnd={endMoment}
                demo={demoServer}
              />
            </CardFrame>
          </AnimatePresence>
        </Rise>

        {fromStart && view.card === "in" && (
          <WhatHappened paidZec={view.paidZec} unfold={playing} delay={reduced ? REDUCED_S * 1000 : HAPPENED_AT_MS} className="mt-4" />
        )}

        {/* Everything below the card moves with it: the fold and the moment change the card's height. */}
        <motion.div layout="position" transition={{ duration: ENTER_S, ease: EASE }} className="grid min-w-0">
          <Collapse show={transparentPaid} gap="pt-4" reduced={reduced} slot="transparent">
            <TransparentNotice />
          </Collapse>
          <Collapse show={demoPay} gap="pt-4" reduced={reduced} slot="demo">
            <DemoPay pass={pass} onSimulate={simulate} underpay={demoUnderpay} />
          </Collapse>
          <Collapse show={showWatch} gap="pt-4" reduced={reduced} slot="watch">
            <WatchLine state={watchState} height={height} confirmations={watchState === "seen" ? { have: 0, need: 1 } : undefined} poll={pollHealth} />
          </Collapse>
          <Collapse show={noWallet} gap="pt-3" reduced={reduced} slot="no-wallet">
            <NoWalletLine />
          </Collapse>
          <Collapse show={view.note === "lateRate"} gap="pt-2" reduced={reduced} slot="late-rate">
            <LateRateNote />
          </Collapse>
          <Collapse show={pass.payments.length > 0} gap="pt-8" reduced={reduced} slot="payments">
            <Payments payments={pass.payments} note={view.note} now={now} />
          </Collapse>

          <PassFacts pass={pass} className="mt-8" />

          <div className="mt-6 flex min-w-0">
            <WhoSees kind="pass" after={after} className="max-md:h-11" />
          </div>

          <Help testnet={pass.testnet} className="mt-8" />

          <DeleteMyData
            number={pass.number}
            canForget={view.canForget}
            reason={view.forgetReason}
            held={heldByTelegram(pass)}
            paidZec={view.paidZec}
            partial={pass.status === "partial"}
            forget={onForget}
            onDeleted={onDataDeleted}
            defaultOpen={initialForgetOpen}
            className="mt-12"
          />
        </motion.div>

        {!pass.lifetime && (
          <RenewTray
            open={renewOpen}
            onOpenChange={onRenewOpenChange}
            pass={pass}
            quote={renewQuoted ? pass.quote : null}
            quoting={quoting}
            onQuote={onRenewQuote}
            seenPayment={view.seenPayment}
            renewed={view.renewed}
            height={height}
            offline={offline}
            pollHealth={pollHealth}
            now={now}
            accessOpen={accessOpen}
            paused={paused}
            quoteError={quoteError}
            onSimulate={simulate}
          />
        )}
      </div>
    </LayoutGroup>
  );
}

// ---------------------------------------------------------------- the coin

const DESKTOP = "(min-width: 768px)";
function subscribeDesktop(cb: () => void) {
  const m = matchMedia(DESKTOP);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}
/** ≥ 768 px; false on the server and in the hydrating render. */
function useDesktop(): boolean {
  return useSyncExternalStore(
    subscribeDesktop,
    () => matchMedia(DESKTOP).matches,
    () => false,
  );
}

/**
 * The page's state object (§3.3, D4): the chrome gate coin, 88 / 112 px, centred; fades in on load (320).
 * No `float` (only the waiting coin's turn loops); `pointerTilt` 0.3 from 768 px only.
 * The state is also set in onHandle (X5, landing O3): the coin is built before WebGL is ready, and a state set
 * then must not be lost. A coin that mounts already open (a later visit) snaps to its settled pose; during the
 * moment it plays the gate (Coin.setState("confirmed") replays it from closed).
 * "still" (expired, the done face) is the closed still with no canvas. Reduced motion: the closed still while
 * waiting or seen, the open-gate still once in (§3.8), and no canvas. Which art shows reads two things:
 *   - a MotionConfig reducedMotion="always" above (?rm=1 in a preview): the same on the server and the client, so the
 *     stills render from the first HTML and three.js never loads;
 *   - the OS setting, through a hook that says false on the server and in the hydrating render (the canvas or not,
 *     the open still or not, would otherwise differ from the server's HTML and fail hydration), then follows the
 *     real value. So on a server-rendered page (the style guide's previews) the hydrating render mounts the canvas
 *     and may start loading three.js before the stills replace it. /p and the Mini App mount this screen only after
 *     a client-side load, where the hook already has the real value.
 */
function CoinSlot({ coin, playing, reduced }: { coin: PassCoin; playing: boolean; reduced: boolean }) {
  const desktop = useDesktop();
  const forced = useContext(MotionConfigContext).reducedMotion === "always";
  const prefers = usePrefersReducedMotion();
  const still = forced || prefers;
  const latest = useRef({ coin, playing });
  useLayoutEffect(() => {
    latest.current = { coin, playing };
  });
  const onHandle = useCallback((h: CoinHandle | null) => {
    if (!h) return;
    const { coin: s, playing: p } = latest.current;
    if (s === "still") return;
    if (s === "confirmed" && !p) h.snap();
    else h.setState(s);
  }, []);

  let art: ReactNode;
  if (coin === "still") art = <ClosedStill />;
  else if (still && coin === "confirmed") art = <OpenStill />;
  else
    art = (
      <Coin
        state={coin}
        mark="gate"
        pointerTilt={desktop ? 0.3 : 0}
        reducedMotion={still}
        onHandle={onHandle}
        className={COIN_BOX}
      />
    );

  return (
    <motion.div
      data-slot="pass-coin"
      data-coin={coin}
      aria-hidden
      className={cn("grid justify-self-center", COIN_BOX, COIN_MASK)}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduced ? REDUCED_S : ENTER_S, ease: EASE }}
    >
      {art}
    </motion.div>
  );
}

/** The closed chrome coin, no canvas (expired, the done face): the same still and framing as Coin's. */
function ClosedStill() {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a fixed still of the coin (D4: no canvas here)
    <img src="/coin/turn-00.png" alt="" draggable={false} className={cn("pointer-events-none scale-[1.095] select-none", COIN_BOX)} />
  );
}

/**
 * The open gate, still (reduced motion once in): the last frame of the CSS spinner's opening strip
 * (public/coin/coin-open@2x.webp, 16 frames; the coin fills 142 of each 192 px frame, the live coin 80% of
 * its box, hence the 1.08 scale).
 */
function OpenStill() {
  return (
    <span
      data-still="open"
      className={cn("pointer-events-none block scale-[1.08] bg-no-repeat", COIN_BOX)}
      style={{ backgroundImage: "url(/coin/coin-open@2x.webp)", backgroundSize: "1600% 100%", backgroundPosition: "100% 0" }}
    />
  );
}

// ---------------------------------------------------------------- the head

/**
 * "Pass #1042" (label) · 4 · plan title (h1) · 12 · the status chip, centred under the coin. The chip changes
 * with the `chip` motion. On You're in the head has no chip: the card right under it says "You're in" twice
 * already (its gold chip, the page's one gold text (D3), and its title), so the head chip closes (height and
 * opacity, 320 ms, with the column; reduced motion: it fades) and comes back as Active once the moment settles.
 * The aria-live line announces each state change after the first render (§3.6): "Payment seen. Waiting for 1
 * confirmation.", or the chip's words. You're in is announced by its card (§3.8), at 640 ms.
 */
function Head({ pass, keyName, reduced }: { pass: PassDTO; keyName: PassStatusKey; reduced: boolean }) {
  const t = useT(screenCopy);
  const ts = useT(states);
  const tp = useT(passStatus);
  const [said, setSaid] = useState<{ key: PassStatusKey; text: string }>({ key: keyName, text: "" });
  if (said.key !== keyName) {
    const text = keyName === "youreIn" ? "" : keyName === "seen" ? tp("announce.seen") : ts(`pass.${keyName}`);
    setSaid({ key: keyName, text });
  }
  return (
    <Rise reduced={reduced} className="mt-4 grid min-w-0 justify-items-center text-center">
      <p className="text-label text-ink-2 tabular-nums">{t("head.label", { number: pass.number })}</p>
      <h1 className="mt-1 max-w-full text-h1 text-balance break-words">{pass.plan.title}</h1>
      <Collapse show={keyName !== "youreIn"} gap="pt-3" reduced={reduced} slot="head-chip">
        <StatusChip kind="pass" status={keyName} />
      </Collapse>
      <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {said.text}
      </p>
    </Rise>
  );
}

// ---------------------------------------------------------------- the state card

/** The card slot: the view's card, or the paused line in place of a pay or partial card (a quote answered 409). */
type ScreenCard = PassCardKind | "paused";
/** Cards that fold away (§3.6): the pay body closes and its amount moves into the status card. */
const FOLDS: ReadonlySet<ScreenCard> = new Set(["pay", "partial"]);
/** Cards that bring their own entry (the seen card rises its content; You're in runs the moment). */
const OWN_ENTRY: ReadonlySet<ScreenCard> = new Set(["seen", "in"]);

/**
 * One state card in the AnimatePresence (popLayout: a leaving card is taken out of the flow at once, so the
 * new one takes its place and the column below re-flows on `layout`). A pay or partial card folds: its inner
 * box closes (height and opacity to 0, 320); popLayout pins the outer box's size, hence the inner one. Other
 * cards crossfade out (180). A card that arrives after the first render fades in (180) unless it brings its
 * own entry. Reduced motion: the pay card goes at once, the rest crossfade in 150.
 */
function CardFrame({ card, reduced, children, ref }: { card: ScreenCard; reduced: boolean; children: ReactNode; ref?: React.Ref<HTMLDivElement> }) {
  const folds = FOLDS.has(card);
  const fade: Transition = { duration: reduced ? REDUCED_S : STATE_S, ease: EASE };
  return (
    <motion.div
      ref={ref}
      data-frame={card}
      className={cn("grid min-w-0", folds && "z-0")}
      initial={OWN_ENTRY.has(card) ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={folds ? undefined : { opacity: 0 }}
      transition={fade}
    >
      {folds ? (
        <motion.div
          className="grid min-w-0"
          exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { height: 0, opacity: 0, overflow: "hidden", transition: { duration: ENTER_S, ease: EASE } }}
        >
          {children}
        </motion.div>
      ) : (
        children
      )}
    </motion.div>
  );
}

function StateCard({
  card,
  entering,
  pass,
  view,
  now,
  quoting,
  playing,
  reduced,
  onPeriods,
  onQuoteExpire,
  quoteError,
  onRenew,
  renewPaused,
  pausedFocus,
  onMomentEnd,
  demo,
}: {
  card: ScreenCard;
  /** This card replaces another on this page view: it plays its entry (read at mount by the seen card). */
  entering: boolean;
  pass: PassDTO;
  view: ReturnType<typeof derivePass>;
  now: number;
  quoting: boolean;
  playing: boolean;
  reduced: boolean;
  onPeriods: (n: number) => void;
  onQuoteExpire: () => void;
  /** The last quote failed (not a paused plan): the pay card's line under its period control. */
  quoteError: QuoteFailure | null;
  onRenew: () => void;
  /** The plan no longer sells passes: the member cards show that line in place of Renew ("focus": after the tray). */
  renewPaused: "line" | "focus" | null;
  /** The keyboard was in this card when the paused answer came: the line in its place takes it. */
  pausedFocus: boolean;
  onMomentEnd: () => void;
  /** Demo mode: the Telegram buttons open the Mini App on sample data (the bot is the in-process fake). */
  demo: boolean;
}) {
  switch (card) {
    case "paused":
      // In the pay card's place: it takes focus if the card it replaces had it (the period control, the hold).
      return <PausedNotice takeFocus={pausedFocus ? "fromCard" : undefined} />;
    case "pay":
      return (
        <ViewTransition name="pay-card" share="morph" default="none">
          <PayCard pass={pass} onPeriods={onPeriods} quoting={quoting} onQuoteExpire={onQuoteExpire} quoteError={quoteError} now={now} layoutId={PASS_AMOUNT_ID} />
        </ViewTransition>
      );
    case "partial":
      return <PartialCard pass={pass} paidZec={view.paidZec} onQuoteExpire={onQuoteExpire} now={now} layoutId={PASS_AMOUNT_ID} />;
    case "seen":
      return (
        <SeenCard
          payment={view.seenPayment}
          now={now}
          enter={entering}
          layoutId={reduced ? undefined : PASS_AMOUNT_ID}
          chip={false}
          renewal={pass.status === "grace"}
        />
      );
    case "in":
      return (
        <YoureIn
          expiresAt={pass.expiresAt}
          lifetime={pass.lifetime}
          paidZec={view.paidZec}
          telegramUrl={pass.telegramUrl}
          bound={heldByTelegram(pass)}
          play={playing}
          now={now}
          onMomentEnd={onMomentEnd}
          demo={demo}
        />
      );
    case "member":
    case "grace":
    case "expired":
      return <MemberCard card={card} pass={pass} onRenew={onRenew} paused={renewPaused} now={now} chip={false} bound={heldByTelegram(pass)} demo={demo} />;
  }
}

// ---------------------------------------------------------------- no wallet yet

/**
 * Under a testnet pay card: someone with no testnet wallet is one link from the guide (/start sets up Zingo, Zkool or
 * Vizor and the faucet), and can open a pass payment the team made on 19 Dec in the explorer meanwhile.
 */
function NoWalletLine() {
  const t = useT(passPay);
  return (
    <div data-slot="no-wallet-line" className="grid min-w-0 gap-2 text-small">
      <p className="text-pretty">
        <Link href="/start" transitionTypes={NAV_FORWARD} className="group/guide inline text-ink underline decoration-stroke-strong underline-offset-4 hover:decoration-ink">
          {t("noWallet.line")}
          <ArrowRight aria-hidden className="ml-1 inline size-3.5 align-[-0.15em] transition-transform duration-(--dur-ui) ease-q group-hover/guide:translate-x-0.5 motion-reduce:transition-none" />
        </Link>
      </p>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <span>{t("noWallet.live")}</span>
        <TxidChip txid={LIVE_PASS_TXID} network="testnet" note={false} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- help

/** §3.3 "help": three questions in an accordion. Testnet asks how to get TAZ (and links the guide). */
function Help({ testnet, className }: { testnet: boolean; className?: string }) {
  const t = useT(screenCopy);
  const id = useId();
  return (
    <section aria-labelledby={id} data-slot="pass-help" className={cn("grid min-w-0 gap-2", className)}>
      <h2 id={id} className="text-h3">
        {t("help.title")}
      </h2>
      <Accordion type="single" collapsible className="border-y border-stroke">
        <AccordionItem value="coins">
          <AccordionTrigger>{t(testnet ? "help.tazQ" : "help.walletQ")}</AccordionTrigger>
          <AccordionContent>
            <p>{t(testnet ? "help.tazA" : "help.walletA")}</p>
            {testnet && (
              <p>
                <Link href="/start" transitionTypes={NAV_FORWARD}>
                  {t("help.guide")}
                </Link>
              </p>
            )}
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="hold">
          <AccordionTrigger>{t("help.holdQ")}</AccordionTrigger>
          <AccordionContent>
            <p>{t("help.holdA")}</p>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="amount">
          <AccordionTrigger>{t("help.amountQ")}</AccordionTrigger>
          <AccordionContent>
            <p>{t("help.amountA")}</p>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="account">
          <AccordionTrigger>{t("help.accountQ")}</AccordionTrigger>
          <AccordionContent>
            <p>{t("help.accountA")}</p>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="sees">
          <AccordionTrigger>{t("help.seesQ")}</AccordionTrigger>
          <AccordionContent>
            <p>{t("help.seesA")}</p>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </section>
  );
}

// ---------------------------------------------------------------- motion helpers

/**
 * A block under the card that comes and goes with the state (the WatchLine, the late-rate line, the payments):
 * it opens and closes its height with its gap (320, ease-q) and fades, so what follows moves smoothly instead
 * of jumping. Nothing moves on the first render. Reduced motion: the height snaps, the fade takes 150.
 */
function Collapse({ show, gap, reduced, slot, children }: { show: boolean; gap: string; reduced: boolean; slot: string; children: ReactNode }) {
  const t: Transition = reduced
    ? { height: { duration: 0 }, opacity: { duration: REDUCED_S, ease: "linear" } }
    : { duration: ENTER_S, ease: EASE };
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          key={slot}
          data-collapse={slot}
          className="min-w-0 overflow-hidden"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={t}
        >
          <div className={cn("min-w-0", gap)}>{children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * §1.3 `rise` on page load: y 8 → 0 and opacity, 320 ms; reduced motion: opacity, 150 ms. `skip`: none.
 * The initial state is the same on the server and the client (a reduced-motion branch here would render a different
 * transform than the server's HTML and fail hydration); under reduced motion, MotionConfig reducedMotion="user"
 * (components/providers.tsx) skips the y move and only the fade runs.
 */
function Rise({
  delay = 0,
  reduced,
  skip = false,
  className,
  children,
  ref,
}: {
  delay?: number;
  reduced: boolean;
  skip?: boolean;
  className?: string;
  children: ReactNode;
  ref?: React.Ref<HTMLDivElement>;
}) {
  return (
    <motion.div
      ref={ref}
      className={className}
      initial={skip ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? REDUCED_S : ENTER_S, delay: reduced ? 0 : delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}
