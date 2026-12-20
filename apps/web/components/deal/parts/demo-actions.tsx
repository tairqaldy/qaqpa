"use client";

// DemoActions (.loop/web/flow-spec.md §4.15, D11; job D3): web controls for a deal, only when the server runs in demo
// mode (`deal.demo === true`). There the server lets a bare page token act with the in-memory wallet, so
// `pnpm demo:deal` still works from the page. On a live server every action happens in the bot (BotStep) and this
// renders nothing.
//
// A solid card, radius 20, padding 20, under the state card:
//   "Demo controls" (text-label) + one line (text-small)
//   accept    an address input (h-12, Geist Mono) + "Accept" (primary). The address is checked here first: trimmed,
//             no spaces, 20–500 characters, `utest` on testnet or `u1` / `zs` on mainnet. Enter submits.
//   decline   ghost "Decline"
//   delivered secondary "Delivered" (no note field)
//   confirm   primary "Received, all good"
//   dispute   attention style: glass-strong, white text, AlertCircle, never red (R16) "There's a problem"
//   simulatePayment / simulateTransfer   secondary "Simulate payment" (awaiting_payment) and "Simulate ownership
//             transfer" (awaiting_transfer), with the line "Demo only: nothing real is sent or transferred." in place
//             of the usual one: no bot button does these (the buyer's wallet pays; Telegram moves the channel).
// Labels are the bot's buttons word for word (lib/i18n/flow/deal-bot.ts `bot.*`). No confirm trays: this is a demo
// panel. Buttons sit in a row with gap 12 and stack, full width, below 480 px.
//
// `onAction(action, { address })` posts …/accept|decline|delivered|confirm|dispute (or the demo simulate route) and
// resolves once the page has the new DealDTO; reject with the error (an ApiError from lib/api.ts, or anything with
// `status`, `code` and `message`).
// The answer shows inline under the button that caused it (§4.15 table, attention tone: white text and AlertCircle).
// A 401 means the side belongs to a Telegram account: the controls go away, that line stays, `onUnauthorized` fires
// (the page may hide the card; the BotStep stays). A 409 asks the page to refetch, which it does in `onAction`; then
// `onStale` fires so the page keeps this card (`keep`) until its line has been read, even when the refreshed deal
// leaves no action here. "Already paid" (Simulate payment a moment after the other page did) gets its own line, and
// the button stays hidden: the payment shows up within seconds and the card moves on.
// A simulated step that answers with the deal still in the same status (a server whose jobs take the step on seconds
// later: the bot checks the new owner, the wallet counts the payment) hides its button and shows a spinner line in its
// place, "Transfer simulated. The bot checks the new owner in a few seconds.", until the status moves; the page reads
// fast meanwhile (deal-page.tsx DEMO_RUSH_MS). So the page never looks idle and the step can't be pressed twice. (The
// demo server now moves a transfer to verified on the call itself; then the card simply changes.)
// Focus: when the pressed button goes (the waiting line, a 409 line), focus moves to that line (tabIndex -1), so a
// keyboard or screen-reader user isn't left on <body>; a new state card takes it from there (deal-screen.tsx, which
// also moves it to the state card when a held 409 card closes). An answer a preview starts with never takes focus.
// Long labels wrap inside their button (`btn`), so nothing runs past the card on a narrow phone.

import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from "react";
import { AlertCircle, ArrowRightLeft, Check, FlaskConical, Loader2, X } from "lucide-react";
import { useIsPresent } from "motion/react";
import { useNetwork } from "@/components/primitives/network";
import { StatefulButton } from "@/components/primitives/stateful-button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DealRole, Network } from "@/lib/dto";
import type { DemoAction } from "@/lib/flow/deal-view";
import { useT } from "@/lib/i18n";
import { common } from "@/lib/i18n/common";
import { dealBot } from "@/lib/i18n/flow/deal-bot";
import { cn } from "@/lib/utils";

export type { DemoAction } from "@/lib/flow/deal-view";

/** The §4.15 rows, plus the common ones (rate limit, anything else). */
export type DemoErrorKind =
  | "unauthorized" | "deadline" | "already" | "limit" | "paid" | "address" | "other" | "network" | "rateLimited" | "generic";

/** The 409 rows: the page refetched before the line shows. */
const STALE_KINDS: ReadonlySet<DemoErrorKind> = new Set(["deadline", "already", "limit", "paid", "other"]);

export interface DemoError {
  kind: DemoErrorKind;
  /** The server's own message (shown in the 400 address row). */
  message: string;
}

/** Which §4.15 row an error from `onAction` belongs to. Reads `status`, `code` and `message` (ApiError's shape). */
export function demoErrorOf(error: unknown, action: DemoAction): DemoError {
  const e = (error ?? {}) as { status?: unknown; code?: unknown; message?: unknown };
  const status = typeof e.status === "number" ? e.status : null;
  const code = typeof e.code === "string" ? e.code : null;
  const message = typeof e.message === "string" ? e.message : "";
  if (status === 401 || code === "unauthorized") return { kind: "unauthorized", message };
  if (status === 409 || code === "conflict") {
    if (/deadline[^.]*has passed/i.test(message)) return { kind: "deadline", message };
    if (/already accepted/i.test(message)) return { kind: "already", message };
    if (/at its limit/i.test(message)) return { kind: "limit", message };
    if (/already paid/i.test(message)) return { kind: "paid", message };
    return { kind: "other", message };
  }
  if ((status === 400 || code === "invalid") && action === "accept") return { kind: "address", message };
  if (status === 429 || code === "rate_limited") return { kind: "rateLimited", message };
  if (status === 0 || error instanceof TypeError || (code === "unavailable" && status === null)) return { kind: "network", message };
  return { kind: "generic", message };
}

/** §4.15 client check: trimmed, no spaces, 20–500 characters, `utest` on testnet, `u1` or `zs` on mainnet. */
export function isDemoAddress(value: string, network: Network): boolean {
  const v = value.trim();
  if (v.length < 20 || v.length > 500 || /\s/.test(v)) return false;
  return network === "mainnet" ? v.startsWith("u1") || v.startsWith("zs") : v.startsWith("utest");
}

export interface DemoActionsProps {
  /** deriveDeal(...).demoActions: [] unless deal.demo. */
  actions: readonly DemoAction[];
  /** The viewer's side: a buyer accepts with a refund address, a seller with a payout address. */
  role: DealRole;
  /** Post the action; resolve when the page holds the new DealDTO, reject with the server's error. */
  onAction: (action: DemoAction, input?: { address: string }) => Promise<void>;
  /** deal.demo. False renders nothing (so does an empty `actions`). Default true. */
  demo?: boolean;
  /** Defaults to the network of /api/health. */
  network?: Network;
  /** A 401: this side belongs to a Telegram account. */
  onUnauthorized?: () => void;
  /** A 409: the page refetched; keep this card (`keep`) a moment so its line can be read. */
  onStale?: () => void;
  /** Render the card even when `actions` is empty (its last line is still showing). */
  keep?: boolean;
  /**
   * The deal's status. A 409 line belongs to the state the page refreshed into: once the status moves on again and
   * the card has buttons, the line goes (it would describe a step that is long gone). Left out: the line stays.
   */
  status?: string;
  /** The card's title level; the deal page's state card title is an h2. */
  headingAs?: "h2" | "h3";
  /** Preview routes only: start with an address typed in, the address check failed, or an answer already shown. */
  preview?: { address?: string; invalid?: boolean; error?: { action: DemoAction; error: unknown } };
  className?: string;
}

export function DemoActions({ demo = true, actions, keep = false, ...rest }: DemoActionsProps) {
  if (!demo || (actions.length === 0 && !keep)) return null;
  return <DemoCard actions={actions} {...rest} />;
}

/** Thrown inside the accept action when the address check fails; never reaches the server. */
const CLIENT_INVALID = Symbol("address-invalid");

/** `at`: the deal status the page refreshed into when a 409 line first showed (set on that render). */
type Shown = DemoError & { action: DemoAction; at?: string };

/** A simulated step the server took while the deal kept its status: the waiting line shows until the status moves. */
type Waiting = { action: "simulatePayment" | "simulateTransfer"; at: string | undefined };

/** Focus `el` if focus would otherwise be lost: on <body>, gone with a removed button, or still inside `card`. */
function takeFocus(el: HTMLElement | null, card: HTMLElement | null) {
  if (!el) return;
  const active = document.activeElement;
  const lost = !active || active === document.body || !active.isConnected || (card !== null && card.contains(active));
  if (lost && active !== el) el.focus({ preventScroll: true });
}

function DemoCard({
  actions,
  role,
  onAction,
  network: networkProp,
  onUnauthorized,
  onStale,
  status,
  headingAs: Heading = "h2",
  preview,
  className,
}: Omit<DemoActionsProps, "demo" | "keep">) {
  const t = useT(dealBot);
  const tc = useT(common);
  const net = useNetwork();
  const network = networkProp ?? net.network;
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const [address, setAddress] = useState(preview?.address ?? "");
  const [invalid, setInvalid] = useState(preview?.invalid ?? false);
  const [shown, setShown] = useState<Shown | null>(() =>
    preview?.error ? { action: preview.error.action, ...demoErrorOf(preview.error.error, preview.error.action) } : null,
  );
  const locked = shown?.kind === "unauthorized";
  // A 409 line: note the status it showed in (the refetch is in by then), and drop it once the deal has moved on and
  // this card offers buttons again. Until then (no buttons) the page's hold decides how long the card stays.
  if (shown && status !== undefined && STALE_KINDS.has(shown.kind)) {
    if (shown.at === undefined) setShown({ ...shown, at: status });
    else if (shown.at !== status && actions.length > 0) setShown(null);
  }
  // A simulated step whose deal kept its status: its waiting line stands in for the button until the status moves.
  // A card that is already leaving when the answer lands (the step moved the deal at once; the page's Collapse keeps
  // this card's last status while it closes) keeps its button; one that showed the line keeps the line as it closes.
  const present = useIsPresent();
  const [waiting, setWaiting] = useState<{ step: Waiting; shown: boolean } | null>(null);
  if (waiting && waiting.step.at !== status) setWaiting(null);
  else if (waiting && present && !waiting.shown) setWaiting({ ...waiting, shown: true });
  const waitingFor = waiting && (present || waiting.shown) ? waiting.step.action : null;
  const waits = (a: DemoAction) => waitingFor === a;

  const cardRef = useRef<HTMLElement>(null);
  const waitRef = useRef<HTMLParagraphElement>(null);
  // The pressed button is gone: focus its line (the waiting line, or a 409 / 401 answer) rather than <body>.
  useEffect(() => {
    if (waitingFor) takeFocus(waitRef.current, cardRef.current);
  }, [waitingFor]);
  // Only an answer a press brought takes focus (set in `fail`): a preview that starts with an answer leaves focus alone.
  const pressed = useRef(false);
  const answerKind = shown?.kind ?? null;
  useEffect(() => {
    if (!answerKind || !pressed.current) return;
    pressed.current = false;
    if (STALE_KINDS.has(answerKind) || answerKind === "unauthorized") takeFocus(document.getElementById(`${id}-error`), cardRef.current);
  }, [answerKind, id]);

  const ids = {
    title: `${id}-title`,
    input: `${id}-address`,
    field: `${id}-address-error`,
    error: `${id}-error`,
  };

  const message = (e: DemoError): string => {
    switch (e.kind) {
      case "unauthorized":
      case "deadline":
      case "already":
      case "limit":
      case "paid":
      case "other":
        return t(`demo.error.${e.kind}`);
      case "address":
        return t("demo.error.address", { message: e.message || tc("error.generic") });
      case "network":
        return tc("error.network");
      case "rateLimited":
        return tc("error.rateLimited");
      case "generic":
        return tc("error.generic");
    }
  };

  const fail = (action: DemoAction) => (error: unknown) => {
    if (error === CLIENT_INVALID) {
      setInvalid(true);
      inputRef.current?.focus();
      return;
    }
    const e = demoErrorOf(error, action);
    pressed.current = true;
    setShown({ action, ...e });
    if (e.kind === "unauthorized") onUnauthorized?.();
    else if (STALE_KINDS.has(e.kind)) onStale?.();
  };

  const run = (action: DemoAction) => async () => {
    setShown(null);
    if (action === "accept") {
      const value = address.trim();
      if (!isDemoAddress(value, network)) throw CLIENT_INVALID;
      setInvalid(false);
      await onAction("accept", { address: value });
      return;
    }
    await onAction(action);
    // The status this button was pressed in: when the answer leaves the deal there, the server's jobs take the step
    // on in a few seconds, and the waiting line says so (a deal the call moved on drops the line on its next render).
    if (action === "simulatePayment" || action === "simulateTransfer") setWaiting({ step: { action, at: status }, shown: false });
  };

  const errorFor = (action: DemoAction): ReactNode =>
    shown && shown.action === action ? (
      <AnswerLine id={ids.error} className="min-[480px]:order-last min-[480px]:basis-full">
        {message(shown)}
      </AnswerLine>
    ) : null;

  /**
   * One action: its button, then its answer. Stacked (below 480 px) the answer sits right under its button; in a row
   * the cell dissolves (`contents`), so the buttons keep their row and the answer takes the line under it.
   */
  const cell = (action: DemoAction, button: ReactNode) => (
    <div key={action} className="grid min-w-0 gap-2 min-[480px]:contents">
      {button}
      {errorFor(action)}
    </div>
  );

  // A long label (KK, RU on a 320 px phone) wraps inside the button instead of running out of the card: the Button base
  // is `whitespace-nowrap shrink-0` and a fixed height, so the demo buttons grow in height and never pass the card's width.
  const btn = "w-full max-w-full min-[480px]:w-auto h-auto min-h-12 py-2 text-center whitespace-normal text-balance sm:h-auto sm:min-h-11";
  const describedBy = (action: DemoAction) => (shown?.action === action ? ids.error : undefined);
  const has = (a: DemoAction) => actions.includes(a);

  const buttons: ReactNode[] = [];
  if (has("accept"))
    buttons.push(
      cell(
        "accept",
        <StatefulButton
          type="submit"
          size="lg"
          variant="primary"
          className={btn}
          icon={<Check aria-hidden />}
          label={t("bot.accept")}
          doneLabel={t("demo.sent")}
          aria-describedby={describedBy("accept")}
          onAction={run("accept")}
          onError={fail("accept")}
        />,
      ),
    );
  if (has("decline"))
    buttons.push(
      cell(
        "decline",
        <StatefulButton
          type="button"
          size="lg"
          variant="ghost"
          className={btn}
          icon={<X aria-hidden />}
          label={t("bot.decline")}
          doneLabel={t("demo.sent")}
          aria-describedby={describedBy("decline")}
          onAction={run("decline")}
          onError={fail("decline")}
        />,
      ),
    );
  if (has("delivered"))
    buttons.push(
      cell(
        "delivered",
        <StatefulButton
          type="button"
          size="lg"
          variant="secondary"
          className={btn}
          icon={<Check aria-hidden />}
          label={t("bot.delivered")}
          doneLabel={t("demo.sent")}
          aria-describedby={describedBy("delivered")}
          onAction={run("delivered")}
          onError={fail("delivered")}
        />,
      ),
    );
  if (has("confirm"))
    buttons.push(
      cell(
        "confirm",
        <StatefulButton
          type="button"
          size="lg"
          variant="primary"
          className={btn}
          icon={<Check aria-hidden />}
          label={t("bot.received")}
          doneLabel={t("demo.sent")}
          aria-describedby={describedBy("confirm")}
          onAction={run("confirm")}
          onError={fail("confirm")}
        />,
      ),
    );
  if (has("dispute"))
    buttons.push(
      cell(
        "dispute",
        // Attention, not danger (R16): glass-strong with white text and an AlertCircle. Never red.
        <StatefulButton
          type="button"
          size="lg"
          variant="secondary"
          className={btn}
          data-tone="attention"
          icon={<AlertCircle aria-hidden />}
          label={t("bot.problem")}
          doneLabel={t("demo.sent")}
          aria-describedby={describedBy("dispute")}
          onAction={run("dispute")}
          onError={fail("dispute")}
        />,
      ),
    );

  /** The waiting line in place of a simulated step's button: a spinner and what the server does next. */
  const waitingLine = (action: Waiting["action"]) => (
    <WaitingLine ref={waitRef}>{t(action === "simulateTransfer" ? "demo.waiting.transfer" : "demo.waiting.payment")}</WaitingLine>
  );

  // "Already paid": the other page's simulated payment is on its way; a second press would only repeat the 409.
  if (has("simulatePayment") && waits("simulatePayment")) buttons.push(cell("simulatePayment", waitingLine("simulatePayment")));
  else if (has("simulatePayment") && shown?.kind !== "paid")
    buttons.push(
      cell(
        "simulatePayment",
        <StatefulButton
          type="button"
          size="lg"
          variant="secondary"
          className={btn}
          icon={<FlaskConical aria-hidden />}
          label={t("demo.simulate.payment")}
          doneLabel={t("demo.sent")}
          aria-describedby={describedBy("simulatePayment")}
          onAction={run("simulatePayment")}
          onError={fail("simulatePayment")}
        />,
      ),
    );
  if (has("simulateTransfer") && waits("simulateTransfer")) buttons.push(cell("simulateTransfer", waitingLine("simulateTransfer")));
  else if (has("simulateTransfer"))
    buttons.push(
      cell(
        "simulateTransfer",
        <StatefulButton
          type="button"
          size="lg"
          variant="secondary"
          className={btn}
          icon={<ArrowRightLeft aria-hidden />}
          label={t("demo.simulate.transfer")}
          doneLabel={t("demo.sent")}
          aria-describedby={describedBy("simulateTransfer")}
          onAction={run("simulateTransfer")}
          onError={fail("simulateTransfer")}
        />,
      ),
    );

  // A simulated step stands in for the wallet or Telegram, not for a bot button: the card says nothing real moves.
  const simulates = actions.every((a) => a === "simulatePayment" || a === "simulateTransfer");

  // An answer for an action this card no longer offers or shows (the page refreshed after a 409) sits at the bottom.
  const orphan =
    shown && !locked && (!actions.includes(shown.action) || shown.kind === "paid") ? <AnswerLine id={ids.error}>{message(shown)}</AnswerLine> : null;

  const row =
    buttons.length > 0 ? (
      <div className="flex min-w-0 flex-col gap-3 min-[480px]:flex-row min-[480px]:flex-wrap min-[480px]:items-center">{buttons}</div>
    ) : null;

  return (
    <section
      ref={cardRef}
      data-slot="demo-actions"
      aria-labelledby={ids.title}
      className={cn("surface grid min-w-0 gap-4 rounded-card p-5 text-ink", className)}
    >
      <div className="grid gap-1">
        <Heading id={ids.title} className="text-label">
          {t("demo.title")}
        </Heading>
        {!locked && buttons.length > 0 && <p className="text-small">{t(simulates ? "demo.simulate.note" : "demo.line")}</p>}
      </div>

      {locked && shown ? (
        <AnswerLine id={ids.error}>{message(shown)}</AnswerLine>
      ) : has("accept") ? (
        <form
          noValidate
          className="grid min-w-0 gap-4"
          onSubmit={(e) => {
            // The submit button runs the action itself (StatefulButton's click); Enter in the field clicks it.
            e.preventDefault();
          }}
        >
          <div className="grid min-w-0 gap-2">
            <Label htmlFor={ids.input}>{t(`demo.address.${role}`)}</Label>
            <Input
              ref={inputRef}
              id={ids.input}
              name="address"
              value={address}
              onChange={(e) => {
                setAddress(e.target.value);
                if (invalid) setInvalid(false);
              }}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? ids.field : undefined}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="h-12 font-mono sm:h-12 sm:text-mono"
            />
            <FieldError id={ids.field}>{invalid ? t(`demo.invalid.${network === "mainnet" ? "mainnet" : "testnet"}`) : null}</FieldError>
          </div>
          {row}
        </form>
      ) : (
        row
      )}
      {orphan}
    </section>
  );
}

/**
 * A server answer under its button: attention tone (white text, AlertCircle), read out when it appears. Focusable from
 * script (tabIndex -1): when its button has gone, focus lands here instead of on <body>.
 */
function AnswerLine({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" tabIndex={-1} data-slot="demo-answer" className={cn("flex items-start gap-1.5 text-small text-ink outline-none", className)}>
      <AlertCircle aria-hidden className="mt-[0.2em] size-3.5 shrink-0" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/**
 * In place of a simulated step's button while the server's jobs take the step on: a turning Loader2 (it holds still
 * under reduced motion) and one line, as tall as the button (h-12), so nothing below moves. A polite status, and focusable
 * from script: the button it replaces had focus.
 */
function WaitingLine({ ref, children }: { ref?: Ref<HTMLParagraphElement>; children: ReactNode }) {
  return (
    <p
      ref={ref}
      role="status"
      tabIndex={-1}
      data-slot="demo-waiting"
      className="flex min-h-12 min-w-0 items-center gap-2 text-small text-pretty text-ink outline-none"
    >
      <Loader2 aria-hidden className="size-4 shrink-0 motion-safe:animate-spin" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}
