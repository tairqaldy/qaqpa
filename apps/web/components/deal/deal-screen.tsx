"use client";

// The Kepil deal page, its pure half (flow spec §4.3–§4.15, D4, D9, D11; job D8). Props in, UI out: the data shell
// (deal-page.tsx) fetches, polls and posts the demo actions; the previews (/styleguide/flow/deal/*) pass fixtures.
//
//   head: "Kepil #7 · You are the buyer" · title (h1) · chip
//   · 16 · vault stage (still, or the one CoinStage canvas while a change plays)
//   · 24 · state card (its last block is the BotStep when there is one; the receipt follows a final card)
//   · 16 · demo controls (deal.demo only) · 16 · WatchLine (while the 3 s poll runs)
//   · 32 · timeline · 32 · terms · 16 · amounts · 16 · my address · 24 · who-sees pill · 24 · custodial note
//   · 32 · questions · [48 · Delete my data, once the deal is over and the shell gives `onForget`; on a live server
//   the /forget line and "Open the bot" instead (`forgetHere`)]
// After a 200 from Delete my data the done face replaces the column (DealDataDeleted).
// Column: the shell's 560 px pay column, as the pass page (side padding 16 / 24, top 24 / 48, bottom 96).
//
// State (lib/flow/deal-view.ts deriveDeal): `memory` is the device memory as it was before the latest write (§4.1),
// so a change watched live and the reload after the wallet hand-off both play the vault. The screen keeps only UI
// state of its own: the vault moment and which card is new on this page view.
//
// Motion (§1.3; each with a reduced-motion fallback):
//   load      the head and the card rise (y 8 → 0, 320, 40 ms apart); the vault fades in (320).
//   fold      §4.5: the pay card closes (height and opacity to 0, 320) and its amount moves into the seen card on
//             layoutId "deal-amount"; everything below slides up on `layout`. Reduced: a 150 ms crossfade.
//   moment    §4.6, §4.10: the vault plays buyer → held (or held → released / refunded) on its canvas; the chip
//             swaps; the new card crossfades (180) and the held cards rise their content from 180 ms; at 900 ms the
//             vault says "Kepil holds the money." A release or refund turns its amount gold when the vault's move
//             ends, and the sheen runs once. Reduced: the vault's still crossfades (150), the amount turns gold then.
// One live canvas at most (D4): the vault, only while a change plays and for the rest of that visit.

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, LayoutGroup, motion, useReducedMotionConfig, type Transition } from "motion/react";
import { Clock } from "lucide-react";
import { NAV_FORWARD } from "@/components/flow/page-transition";
import { Money } from "@/components/primitives/money";
import { WatchLine } from "@/components/primitives/watch-line";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import type { DealDTO, DealForgetResponse } from "@/lib/dto";
import type { DealMemory } from "@/lib/flow/deal-memory";
import { deriveDeal, type DealCard, type DealView, type DemoAction, type VaultState } from "@/lib/flow/deal-view";
import { zecToZat } from "@/lib/flow/status";
import { clockDateTime } from "@/lib/flow/time";
import { defineDict, useT } from "@/lib/i18n";
import { fillTemplate } from "@/lib/i18n/flow/pass-status";
import { cn } from "@/lib/utils";
import { BotStep, DemoLocked } from "./parts/bot-step";
import { DealHead } from "./parts/deal-head";
import { DealPay, DealSeenLine } from "./parts/deal-pay";
import { DealReceipt } from "./parts/deal-receipt";
import { DealTerms } from "./parts/deal-terms";
import { DealTimeline } from "./parts/deal-timeline";
import { DeliveredCard } from "./parts/delivered-card";
import { DealDataDeleted, DealForget } from "./parts/deal-forget";
import { DemoActions } from "./parts/demo-actions";
import { FinalCard, finalHasGold } from "./parts/final-card";
import { HeldCard } from "./parts/held-card";
import { PayoutCard } from "./parts/payout-card";
import { ProblemCard } from "./parts/problem-card";
import { SellerWait } from "./parts/seller-wait";
import { VaultSlot } from "./parts/vault-slot";

const EASE = [0.2, 0.8, 0.2, 1] as const;
/** §1.3: 320 enter, fold and shared element; 180 state change; 150 the reduced-motion crossfade. */
const ENTER_S = 0.32;
const STATE_S = 0.18;
const REDUCED_S = 0.15;
/** Page load: the card rises 40 ms after the head. */
const STAGGER_S = 0.04;
/** §4.1: the poll that means money is moving; the WatchLine shows while it runs. */
const MONEY_POLL_MS = 3_000;
/**
 * A demo action answered 409 (the deal moved on in another tab or page): the page has refetched, and the demo card
 * stays this long with its line, even when the new state leaves it no button, so the line can be read.
 */
const DEMO_ANSWER_HOLD_MS = 6_000;
/** A demo action's result may land a while after the call (a simulated step); focus follows it this long at most. */
const ACTION_FOCUS_MS = 45_000;
/**
 * An offer lapses when its deadline no longer leaves 30 minutes to pay and 2 hours to hand over
 * (packages/core/src/deals.ts: MIN_PAY_WINDOW_SEC + HANDOVER_RESERVE_SEC; the sweep cancels it then).
 */
const OFFER_LAPSE_MS = (30 * 60 + 2 * 3600) * 1000;

/** Words only this screen uses: the offered card (§4.4) and the questions (§4.3 "help"). EN, RU and KK complete. */
const screenCopy = defineDict({
  en: {
    offered: {
      theirsTitle: "Review the deal",
      mineTitle: "Waiting for the other side",
      buyerService: "You pay {price} into Kepil. Kepil holds it until you confirm delivery, then pays the seller {sellerGets}.",
      buyerTransfer: "You pay {price} into Kepil. Kepil holds it until the bot sees {asset} handed over to you, then pays the seller {sellerGets}.",
      sellerService: "The buyer pays {price} into Kepil. After delivery you get {sellerGets}; the Kepil fee is {fee} ({rate}).",
      sellerTransfer: "The buyer pays {price} into Kepil. Once the bot confirms the hand-over you get {sellerGets}; the Kepil fee is {fee} ({rate}).",
      rate: { pct: "1%", floor: "the minimum" },
      asset: "the channel",
      lapse: "The offer lapses on {at} if both sides haven't accepted.",
    },
    help: {
      title: "Questions",
      tazQ: "How do I get TAZ?",
      tazA: "TAZ are free test coins with no value. Install a testnet wallet (Zingo, Zkool or Vizor), copy its Unified Address and ask the faucet for coins. The guide shows each step.",
      guide: "Open the guide",
      walletQ: "Which wallet can pay?",
      walletA: "Any Zcash wallet that opens a payment link or scans a QR code. Pay from its shielded balance: then the chain doesn't show who paid or how much.",
      deadlineQ: "What if the deadline passes?",
      deadlineA: "If the seller hasn't delivered or handed over by the deadline, Kepil refunds the buyer what arrived, minus the network fee. If a channel's owner isn't clear at the deadline, the operator decides.",
      botQ: "Why do the steps happen in the bot?",
      botA: "Anyone who has this link can open this page, so the page can't accept the deal, mark it delivered or answer for you. In the bot your Telegram account proves it's you, so those steps happen there.",
      botDemoA: "On a live server this page can't take these steps: they happen in the bot, where your Telegram account proves it's you. This server runs in demo mode, so the demo controls here can take them too, unless this side is already linked to a Telegram account.",
    },
  },
  ru: {
    offered: {
      theirsTitle: "Проверьте условия",
      mineTitle: "Ждём вторую сторону",
      buyerService: "Вы вносите {price} в Kepil. Kepil держит деньги, пока вы не подтвердите получение, затем выплачивает продавцу {sellerGets}.",
      buyerTransfer: "Вы вносите {price} в Kepil. Kepil держит деньги, пока бот не увидит, что {asset} передан вам, затем выплачивает продавцу {sellerGets}.",
      sellerService: "Покупатель вносит {price} в Kepil. После передачи вы получите {sellerGets}; комиссия Kepil — {fee} ({rate}).",
      sellerTransfer: "Покупатель вносит {price} в Kepil. Когда бот подтвердит передачу, вы получите {sellerGets}; комиссия Kepil — {fee} ({rate}).",
      rate: { pct: "1%", floor: "минимальная" },
      asset: "канал",
      lapse: "Предложение сгорит {at}, если обе стороны не примут его.",
    },
    help: {
      title: "Вопросы",
      tazQ: "Где взять TAZ?",
      tazA: "TAZ — бесплатные тестовые монеты без ценности. Установите кошелёк для тестовой сети (Zingo, Zkool или Vizor), скопируйте его Unified Address и запросите монеты в кране. Гид покажет каждый шаг.",
      guide: "Открыть гид",
      walletQ: "Каким кошельком платить?",
      walletA: "Любым кошельком Zcash, который открывает платёжные ссылки или сканирует QR-код. Платите с экранированного баланса: тогда блокчейн не показывает, кто заплатил и сколько.",
      deadlineQ: "Что, если срок пройдёт?",
      deadlineA: "Если продавец не выполнил работу или не передал канал до срока, Kepil вернёт покупателю поступившую сумму за вычетом сетевой комиссии. Если к сроку владелец канала неясен, решает оператор.",
      botQ: "Почему действовать нужно в боте?",
      botA: "Эту страницу может открыть любой, у кого есть ссылка, поэтому страница не может принять условия, отметить передачу или ответить за вас. В боте ваш Telegram подтверждает, что это вы, поэтому эти шаги делаются там.",
      botDemoA: "На рабочем сервере страница не может делать эти шаги: они делаются в боте, где ваш Telegram подтверждает, что это вы. Этот сервер работает в демо-режиме, поэтому демо-управление на странице тоже может их делать, если эта сторона ещё не привязана к аккаунту Telegram.",
    },
  },
  kk: {
    offered: {
      theirsTitle: "Шарттарды тексеріңіз",
      mineTitle: "Екінші тарапты күтеміз",
      buyerService: "Сіз Kepil-ге {price} саласыз. Kepil ақшаны сіз алғаныңызды растағанша ұстайды, содан кейін сатушыға {sellerGets} төлейді.",
      buyerTransfer: "Сіз Kepil-ге {price} саласыз. Kepil ақшаны бот {asset} сізге берілгенін көргенше ұстайды, содан кейін сатушыға {sellerGets} төлейді.",
      sellerService: "Сатып алушы Kepil-ге {price} салады. Тапсырғаннан кейін сіз {sellerGets} аласыз; Kepil комиссиясы — {fee} ({rate}).",
      sellerTransfer: "Сатып алушы Kepil-ге {price} салады. Бот беруді растағанда сіз {sellerGets} аласыз; Kepil комиссиясы — {fee} ({rate}).",
      rate: { pct: "1%", floor: "ең аз мөлшер" },
      asset: "арна",
      lapse: "Екі тарап та қабылдамаса, ұсыныс {at} күшін жояды.",
    },
    help: {
      title: "Сұрақтар",
      tazQ: "TAZ-ды қайдан алуға болады?",
      tazA: "TAZ — құны жоқ тегін тестілік монеталар. Тестілік желіге арналған әмиянды орнатыңыз (Zingo, Zkool немесе Vizor), оның Unified Address мекенжайын көшіріп, крантан монета сұраңыз. Нұсқаулық әр қадамды көрсетеді.",
      guide: "Нұсқаулықты ашу",
      walletQ: "Қай әмиянмен төлеуге болады?",
      walletA: "Төлем сілтемесін ашатын немесе QR кодты оқитын кез келген Zcash әмияны. Экрандалған баланстан төлеңіз: сонда блокчейн кім төлегенін және қанша төлегенін көрсетпейді.",
      deadlineQ: "Мерзім өтіп кетсе ше?",
      deadlineA: "Сатушы мерзімге дейін жұмысты тапсырмаса немесе арнаны бермесе, Kepil сатып алушыға келген соманы желі комиссиясын шегеріп қайтарады. Мерзім келгенде арнаның иесі анық болмаса, мәмілені оператор шешеді.",
      botQ: "Неге әрекеттер ботта жасалады?",
      botA: "Бұл бетті сілтемесі бар кез келген адам аша алады, сондықтан бет сіздің атыңыздан шарттарды қабылдай, тапсыруды белгілей немесе жауап бере алмайды. Ботта Telegram аккаунтыңыз сіз екеніңізді растайды, сондықтан бұл қадамдар сонда жасалады.",
      botDemoA: "Жұмыс серверінде бет бұл қадамдарды жасай алмайды: олар ботта жасалады, онда Telegram аккаунтыңыз сіз екеніңізді растайды. Бұл сервер демо режимде жұмыс істейді, сондықтан бұл тарап Telegram аккаунтына әлі байланбаған болса, беттегі демо басқару да оларды жасай алады.",
    },
  },
});

export interface DealScreenProps {
  deal: DealDTO;
  /** The device memory as it was before the latest write (§4.1); null on a first visit or without storage. */
  memory: DealMemory | null;
  /** The clock (ms) the view model and every clock word use. The shell ticks it; previews freeze it. */
  now: number;
  /** The chain tip for the WatchLine until its own /api/health poll answers (or always, with pollHealth false). */
  height?: number | null;
  /** Let the WatchLine poll /api/health every 15 s (default). Fixtures pass false. */
  pollHealth?: boolean;
  /** The deal poll is failing: the WatchLine says "Connection lost. Retrying…". */
  offline?: boolean;
  /** Demo mode only (§4.15): post the action; resolve once the shell holds the new DealDTO, reject with the error. */
  onAction?: (action: DemoAction, input?: { address: string }) => Promise<void>;
  /** Demo mode only: a 401 (this side belongs to a Telegram account). DemoActions drops its buttons and keeps its line. */
  onUnauthorized?: () => void;
  /**
   * Demo mode only: this side answered 401, so the page can't act for it. The demo controls go; the bot is still the
   * demo server's simulated one, so the BotStep shows its locked line (no link to the live bot) and the hand-over card
   * drops its note about the demo control. deal.demo stays true (it also sets the 3-confirmation payout wait).
   */
  locked?: boolean;
  /** The view's poll interval (§4.1; null for released and refunded). Called on mount and on every change. */
  onPollChange?: (ms: number | null) => void;
  /**
   * POST forget (PRIV-6): resolve with the 200's body, reject with the ApiError. Without it there is no Delete my data
   * (the fixed sample deal). Shown only once the deal is released, refunded, cancelled or expired.
   */
  onForget?: () => Promise<DealForgetResponse>;
  /**
   * This page can delete this side (DealForget `here`): a demo server with its in-memory wallet, or the mock server.
   * Default: deal.demo. False: the /forget line and "Open the bot" stand in place of the button (a live server, where
   * a Telegram account holds every side).
   */
  forgetHere?: boolean;
  /** After a 200 the page shows the done face: stop polling. */
  onDeleted?: (result: DealForgetResponse) => void;
  /** Previews: open the forget tray on mount, or start on the done face. */
  initialForgetOpen?: boolean;
  initialDeleted?: DealForgetResponse | null;
  className?: string;
}

/** The vault change the screen is playing or has played: its target, and whether the move is over. */
interface Moment {
  to: VaultState;
  done: boolean;
}

const noAction = async () => {};

export function DealScreen({
  deal,
  memory,
  now,
  height = null,
  pollHealth = true,
  offline = false,
  onAction = noAction,
  onUnauthorized,
  locked = false,
  onPollChange,
  onForget,
  forgetHere,
  onDeleted,
  initialForgetOpen = false,
  initialDeleted = null,
  className,
}: DealScreenProps) {
  const reduced = useReducedMotionConfig() === true;
  const view = deriveDeal(deal, memory, now);

  // ---- Delete my data (PRIV-6): the done face replaces the column
  const [deleted, setDeleted] = useState<DealForgetResponse | null>(initialDeleted);
  const deletedRef = useRef(onDeleted);
  useEffect(() => {
    deletedRef.current = onDeleted;
  });
  const onDataDeleted = useCallback((r: DealForgetResponse) => {
    setDeleted(r);
    deletedRef.current?.(r);
  }, []);

  // ---- the vault moment (§4.6, §4.10): keyed by the state it plays into, so each change plays once.
  const [moment, setMoment] = useState<Moment | null>(null);
  if (view.vault.live && moment?.to !== view.vault.state) setMoment({ to: view.vault.state, done: false });
  const playing = moment !== null && !moment.done && moment.to === view.vault.state;
  const endMoment = useCallback(() => setMoment((m) => (m && !m.done ? { ...m, done: true } : m)), []);
  // A release or refund turns gold when the vault has finished moving the coin out.
  const settled = !(playing && (moment?.to === "released" || moment?.to === "refunded"));

  // ---- the state card's history: the first card rises with the page; a later one is a change (its entry plays)
  const [cards, setCards] = useState({ current: view.card, changed: false });
  if (cards.current !== view.card) setCards({ current: view.card, changed: true });
  // The held cards rise their content when the deal turned held on this view, or on a reload into the moment.
  const heldEnter = cards.changed || (playing && moment?.to === "held");

  // ---- polling: the shell asks the view (§4.1)
  const pollRef = useRef(onPollChange);
  useEffect(() => {
    pollRef.current = onPollChange;
  });
  useEffect(() => {
    pollRef.current?.(view.pollMs);
  }, [view.pollMs]);

  // ---- focus after a demo action (WCAG 2.4.3): the button that was pressed goes with its state, so when the state
  // card changes, focus moves to the new card's heading. A step that lands later (a simulated step the server's jobs
  // take on seconds after the call) is watched until the card changes, for at most ACTION_FOCUS_MS.
  // Only when focus would otherwise be lost (on <body>, or still in the demo card or the old card); a reader who has
  // moved on keeps their place. A 409's line takes focus in DemoActions instead (the call rejects, so no watch); when
  // that card closes after its hold, the timeout below hands focus to the state card.
  const screenRef = useRef<HTMLDivElement>(null);
  const cardNow = useRef(view.card);
  useEffect(() => {
    cardNow.current = view.card;
  });
  const watch = useRef<{ from: DealCard; at: number } | null>(null);
  const [acted, setActed] = useState(0);
  const act = useCallback(
    async (action: DemoAction, input?: { address: string }) => {
      const from = cardNow.current;
      await onAction(action, input);
      watch.current = { from, at: Date.now() };
      setActed((n) => n + 1);
    },
    [onAction],
  );
  useEffect(() => {
    const w = watch.current;
    if (!w) return;
    if (Date.now() - w.at > ACTION_FOCUS_MS) {
      watch.current = null;
      return;
    }
    if (view.card === w.from) return;
    watch.current = null;
    const root = screenRef.current;
    const frame = root?.querySelector<HTMLElement>(`[data-frame="${view.card}"]`);
    if (!root || !frame) return;
    const active = document.activeElement;
    const oldFrame = active?.closest("[data-frame]");
    const lost =
      !active ||
      active === document.body ||
      !active.isConnected ||
      active.closest("[data-collapse='demo']") !== null ||
      (oldFrame !== null && oldFrame !== undefined && oldFrame !== frame);
    if (lost) focusStateCard(root, view.card);
  }, [view.card, acted]);

  // ---- a 409 line on the demo card: keep the card a moment, even when the refreshed deal leaves it no button. When
  // the hold ends and the card closes, its answer line (which took focus) goes with it: focus the state card first.
  const actionsNow = useRef(view.demoActions.length);
  useEffect(() => {
    actionsNow.current = view.demoActions.length;
  });
  const [pinned, setPinned] = useState(0);
  useEffect(() => {
    if (!pinned) return;
    const id = setTimeout(() => {
      if (actionsNow.current === 0 && document.activeElement?.closest("[data-collapse='demo']")) focusStateCard(screenRef.current, cardNow.current);
      setPinned(0);
    }, DEMO_ANSWER_HOLD_MS);
    return () => clearTimeout(id);
  }, [pinned]);
  const onStale = useCallback(() => setPinned((n) => n + 1), []);

  const demo = deal.demo === true && !locked && (view.demoActions.length > 0 || pinned > 0);
  const seenLine = (view.card === "seen" || view.card === "seenSeller") && !offline;
  const showWatch = view.pollMs === MONEY_POLL_MS && view.card !== "payoutFailed";

  if (deleted) {
    return (
      <div data-screen="deal" data-deleted="" className={cn("grid min-w-0 pt-1 pb-10 md:px-2 md:pt-7", className)}>
        <DealDataDeleted refundAddressKept={deleted.refundAddressKept} focus={initialDeleted === null} className="mt-4" />
      </div>
    );
  }

  return (
    <DemoLocked.Provider value={locked && deal.demo === true}>
      <LayoutGroup id="deal-screen">
        <div
          ref={screenRef}
          data-screen="deal"
          data-key={view.key}
          data-card={view.card}
          data-role={deal.role}
          data-moment={playing ? "play" : moment?.done ? "done" : "none"}
          className={cn("grid min-w-0 pt-1 pb-10 md:px-2 md:pt-7", className)}
        >
          <Rise reduced={reduced}>
            <DealHead deal={deal} statusKey={view.key} quiet={finalHasGold(deal)} />
          </Rise>

          <motion.div
            className="mt-4 min-w-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reduced ? REDUCED_S : ENTER_S, ease: EASE }}
          >
            <VaultSlot vault={view.vault} play={playing} onPlayed={endMoment} />
          </motion.div>

          <Rise delay={STAGGER_S} reduced={reduced} className="relative mt-6 grid min-w-0">
            <AnimatePresence mode="popLayout" initial={false}>
              <CardFrame key={view.card} card={view.card} reduced={reduced}>
                <StateCard deal={deal} view={view} now={now} entering={cards.changed} heldEnter={heldEnter} settled={settled} />
              </CardFrame>
            </AnimatePresence>
          </Rise>

          {/* Everything below the card moves with it: the fold and the moments change the card's height. */}
          <motion.div layout="position" transition={{ duration: ENTER_S, ease: EASE }} className="grid min-w-0">
            <Collapse show={demo} gap="pt-4" reduced={reduced} slot="demo">
              <DemoActions
                actions={view.demoActions}
                role={deal.role}
                demo={deal.demo === true}
                network={deal.testnet ? "testnet" : "mainnet"}
                onAction={act}
                onUnauthorized={onUnauthorized}
                onStale={onStale}
                keep={pinned > 0}
                status={deal.status}
                headingAs="h2"
              />
            </Collapse>
            <Collapse show={showWatch} gap="pt-4" reduced={reduced} slot="watch">
              {seenLine ? (
                <DealSeenLine confs={view.fundingConfs} />
              ) : (
                <WatchLine state={offline ? "offline" : "waiting"} height={height} poll={pollHealth} />
              )}
            </Collapse>

            <DealTimeline deal={deal} now={now} headingAs="h2" className="mt-8" />
            <DealTerms deal={deal} now={now} headingAs="h2" className="mt-8" />
            <Help testnet={deal.testnet} demo={deal.demo === true} className="mt-8" />
            {onForget && (
              <DealForget
                deal={deal}
                here={forgetHere ?? (deal.demo === true && !locked)}
                forget={onForget}
                onDeleted={onDataDeleted}
                defaultOpen={initialForgetOpen}
                className="mt-12"
              />
            )}
          </motion.div>
        </div>
      </LayoutGroup>
    </DemoLocked.Provider>
  );
}

/**
 * Focus the heading of the state card `card` (default: the one the screen shows, its `data-card`), so a keyboard or
 * screen-reader user whose control went with the old state lands on the new one rather than on <body>. The heading is
 * a landing spot from script, not a control: tabIndex -1 and no outline. Returns whether anything took focus.
 */
export function focusStateCard(root: Element | null, card: string | null = root?.getAttribute("data-card") ?? null): boolean {
  const frame = card ? root?.querySelector<HTMLElement>(`[data-frame="${card}"]`) : null;
  if (!frame) return false;
  const target = frame.querySelector<HTMLElement>("h2, h3") ?? frame;
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.classList.add("outline-none");
  target.focus({ preventScroll: true });
  return true;
}

// ---------------------------------------------------------------- the state card

/** Cards that fold away (§4.5, as §3.6): the pay body closes and its amount moves into the seen card. */
const FOLDS: ReadonlySet<DealCard> = new Set(["pay", "partial"]);
/** Cards that bring their own entry (the seen card rises its content; the held cards rise theirs). */
const OWN_ENTRY: ReadonlySet<DealCard> = new Set(["seen", "held", "handover", "delivered", "problem"]);

/**
 * One state card in the AnimatePresence (popLayout: a leaving card is taken out of the flow at once, so the new one
 * takes its place and the column below re-flows on `layout`). A pay or partial card folds: its inner box closes
 * (height and opacity to 0, 320). Other cards crossfade out (180). A card that arrives after the first render fades
 * in (180) unless it brings its own entry. Reduced motion: the pay card goes at once, the rest crossfade in 150.
 */
function CardFrame({ card, reduced, children, ref }: { card: DealCard; reduced: boolean; children: ReactNode; ref?: React.Ref<HTMLDivElement> }) {
  const folds = FOLDS.has(card);
  const fade: Transition = { duration: reduced ? REDUCED_S : STATE_S, ease: EASE };
  return (
    <motion.div
      ref={ref}
      data-frame={card}
      className={cn("grid min-w-0", folds && "z-0")}
      initial={OWN_ENTRY.has(card) && !reduced ? false : { opacity: 0 }}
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
  deal,
  view,
  now,
  entering,
  heldEnter,
  settled,
}: {
  deal: DealDTO;
  view: DealView;
  now: number;
  /** This card replaced another on this page view (read at mount by the cards that rise their content). */
  entering: boolean;
  /** The held cards rise: the deal turned held on this view, or the vault plays it after a reload. */
  heldEnter: boolean;
  /** The vault has finished a release or refund move: the amount may turn gold. */
  settled: boolean;
}) {
  switch (view.card) {
    case "offeredMine":
    case "offeredTheirs":
      return <OfferedCard deal={deal} view={view} now={now} />;
    case "pay":
    case "partial":
    case "seen":
      return <DealPay deal={deal} view={view} now={now} enter={entering} />;
    case "waitBuyer":
    case "seenSeller":
      return <SellerWait deal={deal} view={view} now={now} />;
    case "held":
    case "handover":
      return <HeldCard deal={deal} view={view} now={now} enter={heldEnter} />;
    case "delivered":
      return <DeliveredCard deal={deal} view={view} now={now} enter={entering} />;
    case "problem":
      return <ProblemCard deal={deal} view={view} now={now} enter={entering} />;
    case "received":
    case "payout":
    case "payoutFailed":
      return <PayoutCard deal={deal} view={view} />;
    case "released":
    case "refunded":
      return (
        <div className="grid min-w-0 gap-4">
          <FinalCard deal={deal} view={view} settled={settled} now={now} />
          <DealReceipt deal={deal} view={view} />
        </div>
      );
    case "cancelled":
    case "expired":
      return <FinalCard deal={deal} view={view} now={now} />;
  }
}

/**
 * §4.4: the offer, from this side. offeredTheirs (this side hasn't accepted; it got the link from the invite):
 * "Review the deal" + the role sentence + the BotStep "accept". offeredMine (this side started the deal):
 * "Waiting for the other side" + the role sentence + the BotStep "waitOther". Then the lapse line. No address input,
 * no accept or decline button on the page: accepting happens in the bot (D11).
 */
function OfferedCard({ deal, view, now }: { deal: DealDTO; view: DealView; now: number }) {
  const t = useT(screenCopy);
  const id = useId();
  const mine = view.card === "offeredMine";
  const transfer = view.transfer;
  const money = (zec: string) => <Money zec={zec} size="inherit" className="text-ink" />;

  // The fee is 1% of the price with a floor (0.0001); name the floor when it applies, so "(1%)" is never wrong.
  const priceZat = zecToZat(deal.price.zec);
  const feeZat = zecToZat(deal.fee.zec);
  const atFloor = priceZat !== null && feeZat !== null && feeZat * BigInt(100) > priceZat;
  const asset = deal.terms.assetRef?.trim() || deal.asset?.ref?.trim() || t("offered.asset");

  const key =
    deal.role === "buyer"
      ? transfer
        ? "offered.buyerTransfer"
        : "offered.buyerService"
      : transfer
        ? "offered.sellerTransfer"
        : "offered.sellerService";
  const body = fillTemplate(t(key), {
    price: money(deal.price.zec),
    sellerGets: money(deal.sellerGets.zec),
    fee: money(deal.fee.zec),
    rate: t(atFloor ? "offered.rate.floor" : "offered.rate.pct"),
    asset: <span className="font-medium [overflow-wrap:anywhere] text-ink">{asset}</span>,
  });

  const lapseMs = Date.parse(deal.terms.deliverBy) - OFFER_LAPSE_MS;
  const lapseAt = Number.isFinite(lapseMs) ? new Date(lapseMs).toISOString() : null;

  return (
    <section aria-labelledby={id} data-slot="deal-offered" data-card={view.card} data-role={deal.role} className="surface grid min-w-0 p-6 sm:p-8">
      <h2 id={id} className="text-h2 text-balance break-words">
        {t(mine ? "offered.mineTitle" : "offered.theirsTitle")}
      </h2>
      <p className="mt-2 prose-width text-body text-pretty text-ink-2">{body}</p>
      {view.botStep && <BotStep step={view.botStep} role={deal.role} deal={deal} demo={deal.demo === true} className="mt-4" />}
      {lapseAt && (
        <p data-slot="offer-lapse" className="mt-3 flex min-w-0 items-start gap-1.5 text-small text-pretty">
          <Clock aria-hidden className="mt-[0.2em] size-3.5 shrink-0" />
          <span className="min-w-0">
            {fillTemplate(t("offered.lapse"), {
              at: (
                <time dateTime={lapseAt} className="whitespace-nowrap tabular-nums">
                  {clockDateTime(lapseAt, t.lang, now)}
                </time>
              ),
            })}
          </span>
        </p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- help

/** §4.3 "help": three questions in an accordion. Testnet asks how to get TAZ (and links the guide). */
function Help({ testnet, demo, className }: { testnet: boolean; demo: boolean; className?: string }) {
  const t = useT(screenCopy);
  const id = useId();
  return (
    <section aria-labelledby={id} data-slot="deal-help" className={cn("grid min-w-0 gap-2", className)}>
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
        <AccordionItem value="deadline">
          <AccordionTrigger>{t("help.deadlineQ")}</AccordionTrigger>
          <AccordionContent>
            <p>{t("help.deadlineA")}</p>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="bot">
          <AccordionTrigger>{t("help.botQ")}</AccordionTrigger>
          <AccordionContent>
            <p>{t(demo ? "help.botDemoA" : "help.botA")}</p>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </section>
  );
}

// ---------------------------------------------------------------- motion helpers

/**
 * A block under the card that comes and goes with the state (demo controls, the WatchLine): it opens and closes its
 * height with its gap (320, ease-q) and fades, so what follows moves smoothly. Nothing moves on the first render.
 * Reduced motion: the height snaps, the fade takes 150.
 */
function Collapse({ show, gap, reduced, slot, children }: { show: boolean; gap: string; reduced: boolean; slot: string; children: ReactNode }) {
  const t: Transition = reduced ? { height: { duration: 0 }, opacity: { duration: REDUCED_S, ease: "linear" } } : { duration: ENTER_S, ease: EASE };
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
 * §1.3 `rise` on page load: y 8 → 0 and opacity, 320 ms; reduced motion: opacity, 150 ms. The initial values are the
 * same on the server and the client (useReducedMotionConfig is null on the server, so a `reduced` branch here would
 * render a different transform and fail hydration); under reduced motion, MotionConfig reducedMotion="user"
 * (components/providers.tsx) skips the y move and only the fade runs.
 */
function Rise({ delay = 0, reduced, className, children }: { delay?: number; reduced: boolean; className?: string; children: ReactNode }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? REDUCED_S : ENTER_S, delay: reduced ? 0 : delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}
