"use client";

// /styleguide/flow/deal/<fixture> (flow spec §4.14, §1.6, D9, D12; job D9): the Kepil deal page's pure screen
// (components/deal/deal-screen.tsx) inside the real PublicShell, fed by a fixture from lib/fixtures/deal.ts.
// No network: the WatchLine shows the fixture's block height, and on the demo fixtures the page's demo controls
// answer like the server after a short wait (accept, decline, delivered, confirm, dispute move the deal on).
//
// Every fixture is sample data, so a "Sample" chip sits in the header (D12: judges reach released-seller and the video
// shows refunded-buyer from here). The release fixtures are live deal №1 (its amounts, its deposit transaction and,
// once paid out, its payout); a line above the screen says which are real and names what is made up, and the chip's
// screen-reader line says the page is built from that live deal (SampleTag `live`).
//
// Query (read by PreviewFrame, lib/flow/preview.ts):
//   ?now=<ISO>       moves the frozen clock (default: the fixture's own `now`)
//   ?rm=1            reduced motion          ?lang=ru|kk   the language (the deal's typed words follow it too:
//                                                          fixtureInLang)
//   ?prev=<status>   mounts the deal at that status and changes to the fixture 600 ms later, the way the data shell
//                    sees a poll land: the screen gets the memory as it was before that fetch, so ?prev=releasing on
//                    released-seller plays the vault (one canvas) and turns the amount gold when it ends
//   ?demo=1          the fixture as a demo server shows it (deal.demo): the demo controls, the bot step's demo line,
//                    the hand-over card's demo line; the controls answer like the server (handover-seller?demo=1:
//                    "Simulate ownership transfer" moves the deal to verified and the received card takes focus)
//   ?locked=1        with ?demo=1: this side answered 401 (a Telegram account holds it), as the data shell draws it
//                    then: no demo controls, the bot step's locked line (no link), no hand-over demo line
//   ?stored=<status> writes this device's memory first; the screen then reads it on mount and writes the fixture's
//                    status after, like the data shell (held-return always reads the device, so a reload without
//                    ?stored shows the still once the vault has played)
//   Delete my data (released, refunded, cancelled, expired): with no query the fixture is a live deal (demo false), so
//                    the page shows the /forget line and "Open the bot" in place of the button. These act as a demo
//                    server would (the button and its tray):
//   ?forget=1|401|409|409-payout|kept   "Delete" answers a 200, or that instead (kept: the buyer's refund address
//                    stays); ?tray=forget opens its tray on load; ?deleted=1|kept starts on the done face
// This is a client page: the replay, the device memory and the demo answers are browser state. A fixture that reads
// the device shows the deal skeleton on the server and renders once the browser can read localStorage.

import { Suspense, use, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { notFound } from "next/navigation";
import { DealScreen } from "@/components/deal/deal-screen";
import { LiveTxidLine, SampleTag } from "@/components/deal/sample-deal";
import { DealSkeleton } from "@/components/flow/skeletons";
import { PreviewFrame, useNow, usePreview, useReplay } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";
import { ApiError } from "@/lib/api";
import type { DealDTO, DealEventDTO, DealForgetResponse, DealStatus } from "@/lib/dto";
import { carriesLivePayout, carriesLiveTxid, dealAt, DEAL_FIXTURES, fixtureInLang, isDealFixtureName, payToFor, type DealFixture } from "@/lib/fixtures/deal";
import { isDealStatus, readDealMemory, writeDealMemory, type DealMemory } from "@/lib/flow/deal-memory";
import type { DemoAction } from "@/lib/flow/deal-view";
import { useLang } from "@/lib/i18n";

type SearchParams = Record<string, string | string[] | undefined>;
type Props = { params: Promise<{ fixture: string }>; searchParams: Promise<SearchParams> };

/** A demo action "on the server" takes this long, so the StatefulButton spins. */
const ACTION_MS = 700;
const HOUR = 3_600_000;
/** docs/how-it-works.md: a pay window of 1 h after acceptance; 48 h for the buyer after "Delivered". */
const PAY_WINDOW_MS = HOUR;
const ACCEPT_WINDOW_MS = 48 * HOUR;

const asStatus = (v: string | null | undefined): DealStatus | null => (isDealStatus(v) ? v : null);
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.000Z$/, "Z");

export default function DealFixturePage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={null}>
      <Preview params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function Preview({ params, searchParams }: Props) {
  const { fixture } = use(params);
  const query = use(searchParams);
  const { lang } = useLang();
  const known = isDealFixtureName(fixture);
  const demo = query.demo === "1";
  const f = useMemo(() => {
    if (!known) return null;
    const inLang = fixtureInLang(DEAL_FIXTURES[fixture], lang);
    return demo ? { ...inLang, deal: { ...inLang.deal, demo: true } } : inLang;
  }, [known, fixture, lang, demo]);
  if (!f) notFound();
  const live = carriesLiveTxid(f.deal);
  return (
    <PublicShell flags={{ testnet: f.deal.testnet, demo: f.deal.demo }} right={<SampleTag live={live} />}>
      <PreviewFrame area="deal" fixture={fixture} query={query} now={f.now} memory={{ kind: "deal", id: f.deal.id, role: f.deal.role }}>
        {live && <LiveTxidLine payout={carriesLivePayout(f.deal)} />}
        {/* A new language is a new deal text: the screen starts over (demo answers included). */}
        <FixtureScreen key={lang} f={f} />
      </PreviewFrame>
    </PublicShell>
  );
}

/** Picks how the screen gets its memory: from the device (like the data shell) or from ?prev. */
function FixtureScreen({ f }: { f: DealFixture }) {
  const preview = usePreview();
  const device = f.device === true || asStatus(preview?.stored) !== null;
  return device ? <DeviceScreen f={f} /> : <ReplayScreen f={f} prev={asStatus(preview?.prev)} />;
}

/** The deal after a demo action, as the server answers it (packages/core/src/deals.ts, read only). */
function afterAction(deal: DealDTO, action: DemoAction, input: { address: string } | undefined, now: number): DealDTO {
  const at = iso(now);
  const add = (e: DealEventDTO) => [...deal.timeline, e];
  switch (action) {
    case "accept":
      return {
        ...deal,
        status: "awaiting_payment",
        myAddress: input?.address ?? deal.myAddress,
        payTo: deal.role === "buyer" ? payToFor(deal.id, deal.price.zec) : null,
        payBy: iso(now + PAY_WINDOW_MS),
        timeline: add({ at, type: "accepted" }),
      };
    case "decline":
      return { ...deal, status: "cancelled", payTo: null, timeline: add({ at, type: "cancelled" }) };
    case "delivered":
      return { ...deal, status: "delivered", acceptBy: iso(now + ACCEPT_WINDOW_MS), timeline: add({ at, type: "delivered" }) };
    case "confirm":
      return { ...deal, status: "verified", payout: null, timeline: add({ at, type: "buyer_accepted" }) };
    case "dispute":
      return { ...deal, status: "disputed", timeline: add({ at, type: "disputed" }) };
    case "simulatePayment":
      // The whole price on the network at 0 confirmations: the buyer's card folds to "seen" (payTo goes null).
      return { ...deal, payTo: null, timeline: add({ at, type: "payment_seen" }) };
    case "simulateTransfer":
      return { ...deal, status: "verified", spendableInBlocks: 0, timeline: add({ at, type: "owner_checked", note: "simulated" }) };
  }
}

/**
 * The deal kept in state, so the demo controls move it on. `memory` is the memory as it was before the latest change
 * (§4.1): the status the deal had before the last action, so a change made here plays like a poll landing live.
 */
function usePreviewDeal(fixtureDeal: DealDTO, now: number) {
  const [state, setState] = useState<{ deal: DealDTO; before: DealStatus | null }>({ deal: fixtureDeal, before: null });
  const onAction = useCallback(
    async (action: DemoAction, input?: { address: string }) => {
      await wait(ACTION_MS);
      setState((s) => ({ deal: afterAction(s.deal, action, input, now), before: s.deal.status }));
    },
    [now],
  );
  return { deal: state.deal, changedFrom: state.before, onAction };
}

/** The server's refusals (packages/core/src/deals.ts DEAL_FORGET_REFUSED_* and the actor check), for ?forget. */
const FORGET_REFUSALS: Record<string, ApiError> = {
  "401": new ApiError("unauthorized", "This side of the deal belongs to a Telegram account: use the bot", 401),
  "409": new ApiError("conflict", "This deal is not over yet. Your data can be deleted once it is released, refunded, cancelled or expired.", 409),
  "409-payout": new ApiError("conflict", "A payout or refund of this deal is still on its way. Try again once it is confirmed.", 409),
};

/** "Delete my data": a 200 after a short wait, or the refusal ?forget names. */
function forgetWith(deal: Pick<DealDTO, "id" | "role">, answer: string | undefined): () => Promise<DealForgetResponse> {
  return async () => {
    await wait(ACTION_MS);
    const refusal = answer ? FORGET_REFUSALS[answer] : undefined;
    if (refusal) throw refusal;
    return { dealId: deal.id, role: deal.role, already: false, refundAddressKept: answer === "kept" && deal.role === "buyer" };
  };
}

function Screen({ f, deal, memory, onAction }: { f: DealFixture; deal: DealDTO; memory: DealMemory | null; onAction: (a: DemoAction, input?: { address: string }) => Promise<void> }) {
  const now = useNow();
  const params = usePreview()?.params ?? {};
  const answer = params.forget;
  const onForget = useMemo(() => forgetWith(deal, answer), [deal, answer]);
  const initialDeleted = params.deleted
    ? { dealId: deal.id, role: deal.role, already: false, refundAddressKept: params.deleted === "kept" }
    : null;
  const locked = params.locked === "1";
  // The fixtures are live deals (demo false): the forget query plays a demo server, where the page may act.
  const forgetHere = (deal.demo === true && !locked) || answer !== undefined || params.tray === "forget" || initialDeleted !== null;
  return (
    <DealScreen
      deal={deal}
      memory={memory}
      now={now}
      height={f.height}
      pollHealth={false}
      onAction={onAction}
      locked={locked}
      onForget={onForget}
      forgetHere={forgetHere}
      initialForgetOpen={params.tray === "forget"}
      initialDeleted={initialDeleted}
    />
  );
}

/**
 * The fixture, or with ?prev the deal at that status first. While the earlier status shows, the screen has no memory
 * (a first visit); when the fixture lands it gets { last: prev }, the memory as it was before that fetch was written,
 * so the vault plays exactly as it does live.
 */
function ReplayScreen({ f, prev }: { f: DealFixture; prev: DealStatus | null }) {
  const now = useNow();
  const { deal, changedFrom, onAction } = usePreviewDeal(f.deal, now);
  const before = useMemo(() => (prev && prev !== f.deal.status ? dealAt(f.deal, prev) : null), [prev, f.deal]);
  const shown = useReplay(before, deal);
  let memory: DealMemory | null = changedFrom ? { last: changedFrom } : null;
  if (before && !changedFrom) memory = shown === before ? null : { last: before.status };
  return <Screen f={f} deal={shown} memory={memory} onAction={onAction} />;
}

const noSubscribe = () => () => {};
/** false on the server and in the hydrating render, true after. */
function useInBrowser(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}

/**
 * Like the data shell (§4.1): the memory read on mount is the screen's `memory` (what this device saw before this
 * load), and the fetched deal is written over it after the first render, so the next load shows the still.
 */
function DeviceScreen({ f }: { f: DealFixture }) {
  const inBrowser = useInBrowser();
  if (!inBrowser) return <DealSkeleton still />;
  return <DeviceMemoryScreen f={f} />;
}

function DeviceMemoryScreen({ f }: { f: DealFixture }) {
  const now = useNow();
  const { deal, changedFrom, onAction } = usePreviewDeal(f.deal, now);
  const [stored] = useState(() => readDealMemory(f.deal.id, f.deal.role));
  useEffect(() => {
    writeDealMemory(deal);
  }, [deal]);
  const memory: DealMemory | null = changedFrom ? { last: changedFrom } : stored;
  return <Screen f={f} deal={deal} memory={memory} onAction={onAction} />;
}
