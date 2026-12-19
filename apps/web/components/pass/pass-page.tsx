"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { RotateCcw, Send, Trash2, Wallet } from "lucide-react";
import type { PassDTO, PassStatus } from "@/lib/dto";
import { api, ApiError } from "@/lib/api";
import { USE_MOCKS } from "@/lib/config";
import { usePoll } from "@/lib/use-poll";
import { formatDate, formatDateTime, formatKzt, formatZec, periodLabel, periodOptions } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PublicShell } from "@/components/shell/public-shell";
import { GlassCard } from "@/components/primitives/glass-card";
import { MoneyText } from "@/components/primitives/money-text";
import { Stepper, StatusDot } from "@/components/primitives/stepper";
import { QrCode } from "@/components/primitives/qr-code";
import { CopyField } from "@/components/primitives/copy-field";
import { Countdown } from "@/components/primitives/countdown";
import { Pill } from "@/components/primitives/logo";
import { ErrorCard, PageSkeleton } from "@/components/primitives/page-skeleton";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Gate } from "./gate";
import { PassCard } from "./pass-card";

/** While the status can still change, the page polls every 3 s (api-contract §4). */
const PAYING: ReadonlySet<PassStatus> = new Set(["awaiting", "seen", "partial"]);

export function PassPage({ token }: { token: string }) {
  const load = useCallback(() => api.getPass(token), [token]);
  const { data: pass, error, loading, refresh, replace } = usePoll(load, (p) => PAYING.has(p.status));

  // "You're in" shows when this visit saw the payment go through, not on a later visit.
  const [prevStatus, setPrevStatus] = useState<PassStatus | null>(null);
  const [justIn, setJustIn] = useState(false);
  if (pass && pass.status !== prevStatus) {
    setPrevStatus(pass.status);
    if (pass.status === "active" && prevStatus && PAYING.has(prevStatus)) setJustIn(true);
  }

  if (loading && !pass) return <PageSkeleton />;
  if (!pass) {
    return error?.code === "not_found" ? (
      <ErrorCard title="This link doesn't work" body="Check that you copied the whole link from the bot, or ask the bot for a new one." />
    ) : (
      <ErrorCard
        title="Can't load your pass"
        body={error?.message ?? "Please try again."}
        action={<Button variant="outline" onClick={() => void refresh()} className="justify-self-center"><RotateCcw aria-hidden /> Try again</Button>}
      />
    );
  }

  return (
    <PublicShell flags={pass} right={<Pill>{pass.testnet ? "Testnet" : "Mainnet"}</Pill>}>
      {error && <p role="status" className="rounded-xl border border-dashed border-warn/50 px-3 py-2 text-xs text-warn">Connection lost. Retrying…</p>}
      {PAYING.has(pass.status) ? (
        <Checkout token={token} pass={pass} replace={replace} refresh={refresh} />
      ) : justIn ? (
        <YoureIn pass={pass} />
      ) : (
        <PassView token={token} pass={pass} replace={replace} refresh={refresh} />
      )}
    </PublicShell>
  );
}

type Mutators = { token: string; pass: PassDTO; replace: (p: PassDTO) => void; refresh: () => Promise<void> };

// ------------------------------------------------------------------ checkout

function Checkout({ token, pass, replace, refresh }: Mutators) {
  const owed = pass.remaining ?? pass.quote;
  const uri = pass.remaining?.uri ?? pass.quote.uri;
  const canPick = pass.status === "awaiting";
  const requote = useRequote(token, pass, replace);

  return (
    <>
      <GlassCard className="grid gap-3.5 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="eyebrow">Pass {pass.number} · {pass.plan.title}</p>
            <h1 className="mt-1.5 font-serif text-[28px] leading-[1.05]">{pass.status === "partial" ? "Almost there" : "Join the channel"}</h1>
          </div>
          {pass.status === "awaiting" && <Countdown until={pass.quote.expiresAt} onExpire={() => requote(pass.quote.periods, true)} />}
        </div>

        {canPick && <PeriodPicker pass={pass} onPick={(p) => requote(p)} />}

        <div className="h-px bg-stroke" />
        <div className="grid gap-0.5">
          <span className="text-[12.5px] text-ink-3">{pass.status === "partial" ? "Send the rest" : "Send exactly"}</span>
          <span className="font-mono text-[30px] leading-tight font-medium tracking-tight num">
            {formatZec(owed.zec)}
            <small className="ml-1 text-[15px] text-ink-2">ZEC</small>
          </span>
          <span className="text-sm text-ink-2 num">
            {pass.status === "partial"
              ? `of ${formatZec(pass.quote.zec)} ZEC for ${periodLabel(pass.quote.periods, pass.plan.periodDays).toLowerCase()}`
              : `${formatKzt(pass.quote.kzt)}${pass.plan.periodDays === null ? ", once, never expires" : " at today's rate (NBK + CoinGecko)"}`}
          </span>
        </div>
      </GlassCard>

      <PayPanel address={pass.address} zec={owed.zec} uri={uri} testnet={pass.testnet} />

      <PaymentStatus pass={pass} />

      <DemoControls token={token} pass={pass} refresh={refresh} />

      <Accordion type="single" collapsible className="border-t border-stroke">
        <AccordionItem value="zec" className="border-b-0">
          <AccordionTrigger className="text-ink-2">How do I get ZEC?</AccordionTrigger>
          <AccordionContent className="grid gap-2 text-[13px] text-ink-3">
            {pass.testnet && <p>This is testnet: get free test coins (TAZ) from the faucet at faucet.testnet.valargroup.dev, in a testnet wallet such as Zingo, Zkool or Vizor. They have no value.</p>}
            <p>For real ZEC on mainnet: Qaqpa doesn&apos;t sell or exchange coins; you need ZEC in your own shielded wallet, and we found no licensed platform in Kazakhstan that lists ZEC: check your local rules.</p>
            <p>Qaqpa never asks for a card, a name or an email.</p>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="late" className="border-b-0">
          <AccordionTrigger className="text-ink-2">What if the timer runs out?</AccordionTrigger>
          <AccordionContent className="text-[13px] text-ink-3">
            Nothing is lost. A payment after the timer is valued at the rate of the day it arrives, and the page shows a fresh amount.
          </AccordionContent>
        </AccordionItem>
      </Accordion>
      <p className="text-center text-[11.5px] text-ink-3">When you pay from a shielded balance, Qaqpa sees that pass {pass.number} was paid, not which wallet paid it.</p>
    </>
  );
}

function useRequote(token: string, pass: PassDTO, replace: (p: PassDTO) => void) {
  return useCallback(
    async (periods: number, silent = false) => {
      try {
        const quote = await api.requestQuote(token, periods);
        replace({ ...pass, quote });
        if (silent) toast.info("New amount for today's rate.");
      } catch {
        toast.error("Couldn't get a new amount. Try again.");
      }
    },
    [token, pass, replace],
  );
}

function PeriodPicker({ pass, onPick }: { pass: PassDTO; onPick: (periods: number) => void }) {
  const opts = pass.plan.periodDays === null ? [1] : periodOptions(pass.plan.maxPeriods);
  if (opts.length < 2) return null;
  return (
    <ToggleGroup
      type="single"
      value={String(pass.quote.periods)}
      onValueChange={(v) => v && onPick(Number(v))}
      aria-label="How long"
      className="grid w-full grid-cols-3 gap-1.5"
      spacing={1}
    >
      {opts.map((p) => (
        <ToggleGroupItem
          key={p}
          value={String(p)}
          className="h-auto flex-col gap-0.5 rounded-xl border border-stroke px-1 py-2 data-[state=on]:border-stroke-strong data-[state=on]:bg-glass-strong"
        >
          <b className="text-[13px] font-medium">{periodLabel(p, pass.plan.periodDays)}</b>
          <span className="text-[12px] text-ink-2 num">{formatKzt(Number(pass.plan.price.kzt) * p)}</span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** QR + copyable address and amount + wallet deep link (design.md §7: every QR has copyable text). */
function PayPanel({ address, zec, uri, title, testnet }: { address: string; zec: string; uri: string; title?: string; testnet: boolean }) {
  return (
    <GlassCard className="grid gap-3 p-4" spotlight={false}>
      {title && <p className="font-medium">{title}</p>}
      <div className="grid grid-cols-[132px_1fr] items-center gap-3.5 max-[360px]:grid-cols-1 max-[360px]:justify-items-center">
        <QrCode value={uri} label={`QR code: pay ${zec} ZEC`} className="w-[132px] p-2" />
        <div className="grid gap-1.5">
          <span className="text-[13px] text-ink-2">{testnet ? "Pay from a testnet wallet: Zingo, Zkool or Vizor" : "Pay from the shielded balance of a Zcash wallet"}</span>
          <span className="text-xs text-ink-3">The code holds the address, the amount and the memo. The same details are below as text.</span>
        </div>
      </div>
      <CopyField label="Address (shielded)" value={address} />
      <CopyField label="Amount" value={zec} display={`${zec} ZEC`} />
      <Button asChild size="xl" className="w-full">
        <a href={uri}>
          <Wallet aria-hidden /> Open in wallet
        </a>
      </Button>
    </GlassCard>
  );
}

function PaymentStatus({ pass }: { pass: PassDTO }) {
  const step = pass.status === "seen" ? 1 : 0;
  const latest = pass.payments[0];
  const text =
    pass.status === "seen"
      ? "Payment seen. Waiting for the first block, usually under two minutes."
      : pass.status === "partial"
        ? `Received ${formatZec(pass.payments.reduce((a, p) => a + Number(p.zec), 0).toFixed(8))} ZEC. Send the rest to the same address.`
        : "Waiting for your payment. This page updates by itself.";
  return (
    <GlassCard className="grid gap-3 p-4" spotlight={false} aria-live="polite">
      <Stepper steps={["Waiting", "Seen", "Confirmed", "You're in"]} current={step} />
      <p className="flex items-center gap-2 text-[13.5px] text-ink-2">
        <StatusDot tone={pass.status === "partial" ? "warn" : "live"} />
        {text}
      </p>
      {latest?.simulated && <p className="text-xs text-warn">Simulated payment (demo).</p>}
    </GlassCard>
  );
}

function DemoControls({ token, pass, refresh }: { token: string; pass: PassDTO; refresh: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  if (!pass.demo && !USE_MOCKS) return null;
  // Once a payment is in the mempool, another simulated one would only overpay.
  if (pass.status === "seen") return null;
  const run = async (fraction: number) => {
    setBusy(true);
    try {
      await api.simulatePayment(token, fraction);
      await refresh();
    } catch {
      toast.error("Simulation failed.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-stroke-strong p-3">
      <span className="w-full text-xs text-ink-3">Demo only: no real payment is made.</span>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => run(1)}>Simulate payment</Button>
      {USE_MOCKS && pass.status === "awaiting" && (
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(0.5)}>Simulate underpayment</Button>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ you're in

function YoureIn({ pass }: { pass: PassDTO }) {
  const [replay, setReplay] = useState(0);
  return (
    <>
      <Gate replayKey={replay} />
      <div className="grid gap-1.5 text-center">
        <h1 className="font-serif text-[40px] leading-none">You&apos;re in</h1>
        <p className="text-sm text-ink-2">The bot approved your join request to {pass.plan.title}.</p>
      </div>
      <OpenTelegram url={pass.telegramUrl} />
      <PassCard pass={pass} />
      <Note>Bookmark this page: it is your pass. To renew, pay the same address again from here. Qaqpa keeps your Telegram account linked to the pass while the pass gives access; it doesn&apos;t store your name or wallet.</Note>
      <button type="button" onClick={() => setReplay((r) => r + 1)} className="justify-self-center text-[13px] text-ink-2 underline underline-offset-4">
        Replay the gate
      </button>
    </>
  );
}

function OpenTelegram({ url }: { url: string | null }) {
  if (!url) return null;
  return (
    <Button asChild size="xl" className="w-full">
      <a href={url} target="_blank" rel="noreferrer">
        <Send aria-hidden /> Open Telegram
      </a>
    </Button>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-stroke-strong px-3 py-2.5 text-xs text-ink-2">{children}</p>;
}

// ------------------------------------------------------------------ pass page (active, grace, expired)

function PassView({ token, pass, replace, refresh }: Mutators) {
  const renew = pass.lifetime ? null : <Renew token={token} pass={pass} replace={replace} refresh={refresh} />;
  return (
    <>
      {pass.status === "expired" && (
        <div className="grid gap-1 text-center">
          <h1 className="font-serif text-4xl leading-none">Your pass has ended</h1>
          <p className="text-sm text-ink-2">Pay again below and the bot lets you back in.</p>
        </div>
      )}
      {pass.status === "expired" && renew}

      <PassCard pass={pass} />
      {pass.status === "grace" && (
        <p className="rounded-xl border border-warn/50 bg-warn/10 px-3 py-2.5 text-[13px] text-warn">
          Your pass ended on {pass.expiresAt ? formatDate(pass.expiresAt) : "—"}. You keep access for {pass.plan.graceDays} more days: renew to stay in.
        </p>
      )}
      {pass.status !== "expired" && <OpenTelegram url={pass.telegramUrl} />}

      {!pass.lifetime && pass.expiresAt && pass.status !== "expired" && (
        <GlassCard className="grid gap-1.5 p-4" spotlight={false}>
          <span className="text-xs text-ink-3">Valid until</span>
          <SplitFlap text={formatDate(pass.expiresAt)} />
        </GlassCard>
      )}

      {pass.status !== "expired" && renew}

      <GlassCard className="grid gap-1 p-4" spotlight={false}>
        <p className="font-medium">Payments</p>
        {pass.payments.length === 0 ? (
          <p className="text-sm text-ink-3">No payments yet.</p>
        ) : (
          <ul className="divide-y divide-stroke">
            {pass.payments.map((p, i) => (
              <li key={`${p.at}-${i}`} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 py-2.5 text-[13.5px]">
                <span>{formatDateTime(p.at)}</span>
                <MoneyText kzt={p.kzt} confirmed={p.confirmations > 0} className="text-right font-mono" />
                <span className="text-xs text-ink-3">
                  {p.confirmations === 0 ? "In mempool" : `${p.confirmations.toLocaleString("ru-KZ")} confirmations`}
                  {p.simulated && " · simulated"}
                </span>
                <span className="text-right font-mono text-xs text-ink-3">{formatZec(p.zec)} ZEC</span>
              </li>
            ))}
          </ul>
        )}
        <p className="pt-1 text-xs text-ink-3">Amounts and dates only. No addresses.</p>
      </GlassCard>

      <ForgetMe token={token} />
    </>
  );
}

function Renew({ token, pass, replace, refresh }: Mutators) {
  const requote = useRequote(token, pass, replace);
  const adds = periodLabel(pass.quote.periods, pass.plan.periodDays).toLowerCase();
  return (
    <GlassCard className="grid gap-3 p-4" spotlight={false}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-medium">Renew</span>
        <span className="text-xs text-ink-3">Same address, adds {adds}</span>
      </div>
      <PeriodPicker pass={pass} onPick={(p) => requote(p)} />
      <div className="grid grid-cols-[132px_1fr] items-center gap-3.5 max-[360px]:grid-cols-1">
        <QrCode value={pass.quote.uri} label={`QR code: renew for ${pass.quote.zec} ZEC`} className="w-[132px] p-2" />
        <div className="grid gap-0.5">
          <span className="text-xs text-ink-3">{periodLabel(pass.quote.periods, pass.plan.periodDays)}</span>
          <span className="font-mono text-[22px] font-medium num">{formatZec(pass.quote.zec)}<small className="ml-1 text-[13px] text-ink-2">ZEC</small></span>
          <span className="text-sm text-ink-2 num">{formatKzt(pass.quote.kzt)}</span>
        </div>
      </div>
      <CopyField label="Address (shielded)" value={pass.address} />
      <CopyField label="Amount" value={pass.quote.zec} display={`${pass.quote.zec} ZEC`} />
      <Button asChild variant="outline" size="xl" className="w-full">
        <a href={pass.quote.uri}><Wallet aria-hidden /> Renew in wallet</a>
      </Button>
      <DemoControls token={token} pass={pass} refresh={refresh} />
    </GlassCard>
  );
}

/** Split-flap board for the expiry date (React Bits Split-Flap Text comes in the polish pass). */
function SplitFlap({ text }: { text: string }) {
  return (
    <span className="inline-flex gap-[3px]" aria-label={text}>
      {[...text].map((ch, i) =>
        /\d/.test(ch) ? (
          <span
            key={i}
            aria-hidden
            className="relative grid h-[34px] min-w-[24px] place-items-center rounded-[5px] border border-stroke bg-bg-2 px-1 font-mono text-lg after:absolute after:inset-x-0 after:top-1/2 after:h-px after:bg-stroke"
          >
            {ch}
          </span>
        ) : (
          <span key={i} aria-hidden className="grid min-w-[6px] place-items-center text-ink-3">{ch}</span>
        ),
      )}
    </span>
  );
}

/** F-PASS-8 (P1): forget the Telegram id and the token; payments stay for the creator's books. */
function ForgetMe({ token }: { token: string }) {
  const [done, setDone] = useState(false);
  if (done) return <p className="text-center text-xs text-ink-3">Your data is forgotten. This link will stop working.</p>;
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <button type="button" className={cn("justify-self-center text-[13px] text-danger underline underline-offset-4")}>
          Delete my data
        </button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete your data?</AlertDialogTitle>
          <AlertDialogDescription>
            Qaqpa forgets your Telegram account, this link and your payment memos. The creator keeps the amounts, dates and transaction IDs for their books, with no name attached. The bot&apos;s messages already in your chat stay. This works once the pass gives no access; while it is active or in grace, Qaqpa needs your Telegram account to remove you when it ends (a lifetime pass keeps it while it is active).
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={async () => {
              try {
                await api.forgetPass(token);
                setDone(true);
              } catch (e) {
                toast.error(e instanceof ApiError && e.code === "conflict" ? e.message : "Couldn't delete right now. Try again later.");
              }
            }}
          >
            <Trash2 aria-hidden /> Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
