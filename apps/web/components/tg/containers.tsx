"use client";

// The Mini App's screen containers: each loads its data through the Mini App API (lib/tg/api.ts), declares
// Telegram's bottom buttons for its screen (useChrome), runs the actions, and hands plain props to the pure
// screens in ./screens. Polling follows .loop/web/miniapp-spec.md §1.3: a pass while it waits for money, a
// deal while it can still change, every 3 s, never while Telegram is in the background.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { useCoinUnit } from "@/components/primitives/network";
import { spendConfsOf } from "@/lib/flow/deal-view";
import { formatZec } from "@/lib/format";
import { usePoll } from "@/lib/use-poll";
import { useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";
import { isBadSignIn, isForbidden, isNotFound, isSessionOld, type TgApi } from "@/lib/tg/api";
import { confirmNative, setClosingConfirmation, supports, type MainButtonSpec } from "@/lib/tg/bridge";
import { INTRO_KEY, screenKey } from "@/lib/tg/nav";
import { markLinkShared, readLinkShared, requestHint, sharedKey, subscribeShared, takeHint, type SetupStepId } from "@/lib/tg/setup";
import { TG_DESTRUCTIVE } from "@/lib/tg/theme";
import type { TgCreatorDTO, TgDealActionId, TgDealDetailDTO, TgDealItem, TgPassItem } from "@/lib/tg/types";
import { useTelegram } from "@/lib/tg/use-telegram";
import { dealKeepsPolling, dealPaidViewer, dealPrimary, hasAction, passIsPaying, passKeepsPolling, passMainAction, shareUrl } from "@/lib/tg/view";
import { ApiError } from "@/lib/api";
import { PageMainButton } from "./parts/page-button";
import { CreatorSkeleton, DetailSkeleton, HomeSkeleton } from "./parts/tg-skeletons";
import { CreatorScreen } from "./screens/creator";
import { DealScreen } from "./screens/deal";
import { HomeScreen } from "./screens/home";
import { IntroScreen } from "./screens/intro";
import { PassScreen } from "./screens/pass";
import { StartScreen } from "./screens/start";
import { StateScreen } from "./screens/session";
import { DeclineSheet } from "./sheets/decline";
import { DeliveredSheet } from "./sheets/delivered";
import { PROBLEM_MIN, ProblemSheet } from "./sheets/problem";
import { ReceivedSheet } from "./sheets/received";
import { useChrome, useShell } from "./shell-context";

const NO_CHROME = { main: null, secondary: null };

/** A failed read, as one of the full-screen states. */
function stateOf(e: unknown): "notFound" | "forbidden" | "error" {
  if (isNotFound(e)) return "notFound";
  if (isForbidden(e)) return "forbidden";
  // 5xx and network failures alike: "Can't load this" + Try again; the shell adds the "No connection" banner.
  return "error";
}

/** Reports a 401 from a read to the shell (it switches to "open Qaqpa again"). */
function useAuthFailure(error: unknown) {
  const { fail } = useShell();
  useEffect(() => {
    if (error) fail(error);
  }, [error, fail]);
}

/** Reloads when the Mini App comes back to the front (the shell's beat goes up). */
function useBeat(refresh: () => unknown) {
  const { beat } = useShell();
  useEffect(() => {
    if (beat > 0) void refresh();
  }, [beat, refresh]);
}

/** Reloads when the API client changes (the mock's, when the reader switches language: the sample answers in it). */
function useReloadOnApi(api: TgApi, refresh: () => unknown) {
  const seen = useRef(api);
  useEffect(() => {
    if (seen.current === api) return;
    seen.current = api;
    void refresh();
  }, [api, refresh]);
}

// ---------- intro

export function IntroContainer() {
  const t = useT(tg);
  const s = useShell();
  const { frame } = useTelegram();
  const isCreator = s.me?.isCreator ?? null;
  useChrome("intro", {
    main: {
      text: t("intro.cta"),
      onClick: () => {
        if (!frame) {
          try {
            localStorage.setItem(INTRO_KEY, "1");
          } catch {
            /* private mode: the intro shows again next time */
          }
        }
        // A creator who is not set up lands on home with the checklist in view.
        if (isCreator) requestHint("checklist");
        s.replace({ kind: "home" });
      },
    },
    secondary: null,
  });
  return <IntroScreen testnet={s.me?.testnet ?? true} role={isCreator === null ? null : isCreator ? "creator" : "member"} />;
}

// ---------- home

interface HomeData {
  passes: TgPassItem[] | null;
  deals: TgDealItem[] | null;
  failed: unknown;
  creator: TgCreatorDTO | null;
}

export function HomeContainer() {
  const s = useShell();
  const { api, openWeb, openTelegram, app, mock } = useTelegram();
  const cached = s.cache.get("home") as HomeData | undefined;
  const [data, setData] = useState<HomeData>(cached ?? { passes: null, deals: null, failed: null, creator: null });
  const [attempt, setAttempt] = useState(0);
  useChrome("home", NO_CHROME);

  useEffect(() => {
    let off = false;
    // Only a creator has a channel to set up; the same call the creator screen makes (the API does not change).
    const asCreator = s.me?.isCreator ? api.creator() : Promise.resolve(null);
    Promise.allSettled([api.passes(), api.deals(), asCreator]).then(([p, d, c]) => {
      if (off) return;
      const failed = p.status === "rejected" ? p.reason : d.status === "rejected" ? d.reason : null;
      setData((prev) => {
        const next: HomeData = {
          passes: p.status === "fulfilled" ? p.value : prev.passes,
          deals: d.status === "fulfilled" ? d.value : prev.deals,
          creator: c.status === "fulfilled" ? c.value : prev.creator,
          failed,
        };
        if (!failed) s.cache.set("home", next);
        return next;
      });
    });
    return () => {
      off = true;
    };
  }, [api, s.beat, s.cache, attempt, s.me?.isCreator]);

  const sharedK = sharedKey(data.creator);
  const linkShared = useSyncExternalStore(
    subscribeShared,
    () => readLinkShared(sharedK, !mock),
    () => false,
  );

  useAuthFailure(data.failed);

  const me = s.me;
  if (!me) return <HomeSkeleton />;
  if (data.failed && data.passes === null && data.deals === null && !isBadSignIn(data.failed) && !isSessionOld(data.failed)) {
    return <StateScreen kind={stateOf(data.failed)} onRetry={() => setAttempt((n) => n + 1)} />;
  }
  return (
    <HomeScreen
      me={me}
      passes={data.passes}
      deals={data.deals}
      now={s.now}
      onPass={(number) => s.push({ kind: "pass", number })}
      onDeal={(id) => s.push({ kind: "deal", id })}
      onCreator={() => s.push({ kind: "creator" })}
      onEsep={() => openWeb(me.links.esep)}
      onBot={() => openTelegram(me.bot.url)}
      onWallet={() => s.push({ kind: "start" })}
      creator={data.creator}
      linkShared={linkShared}
      onSetupStep={(id: SetupStepId) => {
        if (id === "price" && (data.creator?.plans.length ?? 0) === 0) return openTelegram(me.bot.url);
        if (id === "link") requestHint("link");
        s.push({ kind: "creator" });
      }}
      onSettings={supports(app, "settings") ? undefined : () => s.openSheet({ kind: "settings" })}
    />
  );
}

// ---------- pass

/** "Get started" (screens/start.tsx): links open through Telegram so the Mini App stays underneath. */
export function StartContainer() {
  const s = useShell();
  const { openWeb, openTelegram } = useTelegram();
  // The wizard declares its own bottom button per step (screens/start.tsx).
  return (
    <StartScreen
      onOpenLink={(url) => (/^https:\/\/t\.me\//.test(url) ? openTelegram(url) : openWeb(url))}
      onDone={() => s.back()}
    />
  );
}

export function PassContainer({ number }: { number: number }) {
  const t = useT(tg);
  const s = useShell();
  const { api, openWeb, openTelegram, haptics } = useTelegram();
  const owner = screenKey({ kind: "pass", number });
  const poll = usePoll(() => api.pass(number), passKeepsPolling);
  useBeat(poll.refresh);
  useReloadOnApi(api, poll.refresh);
  useAuthFailure(poll.error);

  // "You're in": this screen saw the pass go from waiting for money to active (or grace).
  const status = poll.data?.status ?? null;
  const [watch, setWatch] = useState<{ last: typeof status; justIn: boolean }>({ last: null, justIn: false });
  if (status !== watch.last) {
    const turned = watch.last !== null && passIsPaying(watch.last) && (status === "active" || status === "grace");
    setWatch({ last: status, justIn: watch.justIn || turned });
  }
  const justIn = watch.justIn;
  useEffect(() => {
    if (justIn) haptics.success();
  }, [justIn, haptics]);

  const pass = poll.data;
  const action = pass ? passMainAction(pass, s.now) : null;
  useChrome(owner, {
    main:
      pass && action
        ? {
            text: t(action === "pay" ? "pass.pay" : action === "renew" ? "pass.renew" : "pass.invite"),
            onClick: () => {
              // The invite is the bot's one-time link; paying and renewing open the pass page in the browser.
              if (action === "invite") {
                if (pass.channelUrl) openTelegram(pass.channelUrl);
                return;
              }
              openWeb(pass.pageUrl);
              // The sample has no browser to pay in: pay it here, so the click-through shows seen → "You're in".
              if (action === "pay" && api.simulatePay) void api.simulatePay(number).then(() => poll.refresh());
            },
          }
        : null,
    secondary: null,
  });

  if (!pass) {
    if (poll.error && !isBadSignIn(poll.error) && !isSessionOld(poll.error)) {
      return <StateScreen kind={stateOf(poll.error)} onRetry={() => void poll.refresh()} onHome={s.back} />;
    }
    return <DetailSkeleton />;
  }
  return (
    <PassScreen
      pass={pass}
      now={s.now}
      justIn={justIn}
      onInvite={() => pass.channelUrl && openTelegram(pass.channelUrl)}
      onRenew={() => openWeb(pass.pageUrl)}
      onForget={async () => {
        await api.forget(number);
        s.cache.delete("home");
      }}
      onForgotten={s.back}
    />
  );
}

// ---------- deal

type DealSheetKind = "problem" | "delivered" | "decline" | "received";

export function DealContainer({ id }: { id: number }) {
  const t = useT(tg);
  const s = useShell();
  const { api, app, fake, frame, browser, openWeb, openTelegram, haptics } = useTelegram();
  const unit = useCoinUnit();
  const owner = screenKey({ kind: "deal", id });
  const poll = usePoll(() => api.deal(id), dealKeepsPolling);
  useBeat(poll.refresh);
  useReloadOnApi(api, poll.refresh);
  useAuthFailure(poll.error);
  const [busy, setBusy] = useState<TgDealActionId | null>(null);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");

  const navSheet = s.nav.sheet;
  const sheet: DealSheetKind | null = navSheet && navSheet.kind !== "settings" && navSheet.dealId === id ? navSheet.kind : null;

  // §2.6: closing the Mini App asks first while a written problem or note would be lost.
  const unsaved = (sheet === "problem" && problem.trim() !== "") || (sheet === "delivered" && note.trim() !== "");
  useEffect(() => {
    setClosingConfirmation(app, unsaved);
    return () => setClosingConfirmation(app, false);
  }, [app, unsaved]);

  const run = async (kind: TgDealActionId, call: () => Promise<TgDealDetailDTO>, done: string) => {
    if (busy) return;
    setBusy(kind);
    try {
      const d = await call();
      poll.replace(d);
      haptics.success();
      toast(done);
      s.cache.delete("home");
      if (kind === "delivered") setNote("");
      if (kind === "problem") setProblem("");
      if (sheet) s.closeSheet();
    } catch (e) {
      if (isSessionOld(e)) {
        haptics.error();
        toast(t("states.sessionOld"));
      } else if (isBadSignIn(e)) {
        s.fail(e);
      } else if (e instanceof ApiError && e.status === 409) {
        haptics.warning();
        toast(t("toasts.already"));
        if (sheet) s.closeSheet();
        void poll.refresh();
      } else if (e instanceof ApiError && e.status === 429) {
        haptics.warning();
        toast(t("toasts.rate"));
      } else {
        haptics.error();
        toast.error(t("toasts.failed"));
      }
    } finally {
      setBusy(null);
    }
  };

  const deal = poll.data;
  // Deposit confirmations before Kepil pays out: 3 on the demo server, 10 otherwise (as the deal page says).
  const confs = spendConfsOf(deal ?? {});

  // §2.5: success when this screen sees the deal end with money for the viewer (released to the seller,
  // refunded to the buyer).
  const status = deal?.status ?? null;
  const [watch, setWatch] = useState<{ last: typeof status; paid: number }>({ last: null, paid: 0 });
  if (status !== watch.last) {
    const turned = watch.last !== null && dealKeepsPolling({ status: watch.last }) && deal !== null && dealPaidViewer(deal);
    setWatch({ last: status, paid: watch.paid + (turned ? 1 : 0) });
  }
  const paidBeat = watch.paid;
  useEffect(() => {
    if (paidBeat > 0) haptics.success();
  }, [paidBeat, haptics]);

  const primary = deal ? dealPrimary(deal.actions) : null;
  const canSecondary = supports(app, "secondary");

  // "Received, all good" releases the escrow to the seller and can't be undone: it always asks first. Telegram
  // 6.2+ asks with its own OK / Cancel window; older clients and the preview frames get the "received" sheet.
  const releaseMessage = deal ? t("deal.confirmReceived", { amount: formatZec(deal.sellerGets.zec, { unit }) }) : "";
  const release = () => void run("received", () => api.received(id), t("toasts.received", { confs }));
  const askRelease = () => {
    haptics.warning();
    const sheetInstead = () => s.openSheet({ kind: "received", dealId: id });
    if (frame || !supports(app, "popup")) return sheetInstead();
    confirmNative(app, releaseMessage).then((ok) => {
      if (ok) release();
    }, sheetInstead);
  };

  const chrome = ((): { main: MainButtonSpec | null; secondary: MainButtonSpec | null } => {
    if (!deal) return NO_CHROME;
    if (sheet === "delivered") {
      return { main: { text: t("sheets.delivered.send"), progress: busy === "delivered", onClick: () => void run("delivered", () => api.delivered(id, note), t("toasts.delivered")) }, secondary: null };
    }
    if (sheet === "problem") {
      return {
        main: {
          text: t("sheets.problem.send"),
          // An empty report would freeze the money with nothing for the operator to judge.
          enabled: problem.trim().length >= PROBLEM_MIN,
          progress: busy === "problem",
          onClick: () => void run("problem", () => api.problem(id, problem), t("toasts.problem")),
        },
        secondary: null,
      };
    }
    if (sheet === "received") {
      return { main: { text: t("sheets.received.cta"), progress: busy === "received", onClick: release }, secondary: null };
    }
    if (sheet === "decline") {
      return {
        main: {
          text: t("sheets.decline.cta"),
          progress: busy === "decline",
          color: TG_DESTRUCTIVE.button,
          textColor: TG_DESTRUCTIVE.buttonText,
          onClick: () => void run("decline", () => api.decline(id), t("toasts.declined")),
        },
        secondary: null,
      };
    }
    let main: MainButtonSpec | null = null;
    if (primary?.id === "delivered") main = { text: t("deal.actions.delivered"), onClick: () => s.openSheet({ kind: "delivered", dealId: id }) };
    else if (primary?.id === "received") main = { text: t("deal.actions.received"), progress: busy === "received", onClick: askRelease };
    else if (primary?.id === "accept") main = { text: t("deal.actions.accept"), onClick: () => openTelegram(deal.botUrl) };
    else if (primary?.id === "pay") main = { text: t("deal.actions.pay"), onClick: () => openWeb(deal.pageUrl) };
    const secondary =
      canSecondary && hasAction(deal.actions, "problem") ? { text: t("deal.actions.problem"), onClick: () => s.openSheet({ kind: "problem", dealId: id }) } : null;
    return { main, secondary };
  })();
  useChrome(owner, chrome);

  if (!deal) {
    if (poll.error && !isBadSignIn(poll.error) && !isSessionOld(poll.error)) {
      return <StateScreen kind={stateOf(poll.error)} onRetry={() => void poll.refresh()} onHome={s.back} />;
    }
    return <DetailSkeleton />;
  }

  const onSheet = (kind: DealSheetKind) => (open: boolean) => {
    if (!open && sheet === kind) s.closeSheet();
  };
  // A plain browser has no Telegram MainButton under the sheet: its action sits in the sheet's footer. The mock too,
  // so the keyboard reaches it (focus stays inside an open sheet; the fake bottom bar hides its button meanwhile).
  const footer = (browser || fake) && sheet && chrome.main ? <PageMainButton spec={chrome.main} /> : undefined;

  return (
    <>
      <DealScreen
        deal={deal}
        now={s.now}
        network={s.me?.testnet === false ? "mainnet" : "testnet"}
        onDecline={() => s.openSheet({ kind: "decline", dealId: id })}
        onOpenBot={() => openTelegram(deal.botUrl)}
        onCopyAddress={(address) => void navigator.clipboard?.writeText(address).catch(() => undefined)}
        onProblemInPage={canSecondary ? undefined : () => s.openSheet({ kind: "problem", dealId: id })}
      />
      <ProblemSheet open={sheet === "problem"} onOpenChange={onSheet("problem")} text={problem} onText={setProblem} footer={sheet === "problem" ? footer : undefined} />
      <DeliveredSheet open={sheet === "delivered"} onOpenChange={onSheet("delivered")} note={note} onNote={setNote} footer={sheet === "delivered" ? footer : undefined} />
      <DeclineSheet open={sheet === "decline"} onOpenChange={onSheet("decline")} dealId={id} footer={sheet === "decline" ? footer : undefined} />
      <ReceivedSheet
        open={sheet === "received"}
        onOpenChange={onSheet("received")}
        dealId={id}
        sellerGets={deal.sellerGets.zec}
        message={releaseMessage}
        footer={sheet === "received" ? footer : undefined}
      />
    </>
  );
}

// ---------- creator

/** The income counts up once per page load (§1.2), not on every visit. */
let creatorCounted = false;

export function CreatorContainer() {
  const t = useT(tg);
  const s = useShell();
  const { api, openWeb, openTelegram, mock } = useTelegram();
  const [state, setState] = useState<{ view: TgCreatorDTO | null; error: unknown }>(() => ({
    view: (s.cache.get("creator") as TgCreatorDTO | undefined) ?? null,
    error: null,
  }));
  const [countUp] = useState(() => !creatorCounted);
  const [focusLink] = useState(() => takeHint("link"));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let off = false;
    api.creator().then(
      (view) => {
        if (off) return;
        s.cache.set("creator", view);
        setState({ view, error: null });
      },
      (error) => {
        if (!off) setState((prev) => ({ view: prev.view, error }));
      },
    );
    return () => {
      off = true;
    };
  }, [api, s.beat, s.cache, attempt]);

  useEffect(() => {
    if (state.view) creatorCounted = true;
  }, [state.view]);
  useAuthFailure(state.error);

  const view = state.view;
  useChrome("creator", {
    main: view ? { text: t("creator.dashboard"), onClick: () => openWeb(view.dashboardUrl) } : null,
    secondary: null,
  });

  if (!view) {
    if (state.error && !isBadSignIn(state.error) && !isSessionOld(state.error)) {
      return <StateScreen kind={stateOf(state.error)} onRetry={() => setAttempt((n) => n + 1)} onHome={s.back} />;
    }
    return <CreatorSkeleton />;
  }
  return (
    <CreatorScreen
      view={view}
      now={s.now}
      countUp={countUp}
      onShare={(plan) => {
        if (!plan.joinUrl) return;
        markLinkShared(sharedKey(view), !mock);
        openTelegram(shareUrl(plan.joinUrl, t("creator.shareText", { title: plan.title })));
      }}
      onCopy={(url) => {
        void navigator.clipboard
          ?.writeText(url)
          .then(() => {
            markLinkShared(sharedKey(view), !mock);
            toast(t("toasts.copied"));
          })
          .catch(() => toast.error(t("toasts.failed")));
      }}
      focusLink={focusLink}
    />
  );
}
