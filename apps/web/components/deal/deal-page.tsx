"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { Check, Info, RotateCcw, Wallet } from "lucide-react";
import type { DealDTO, DealEventDTO, DealStatus } from "@/lib/dto";
import { api } from "@/lib/api";
import { USE_MOCKS } from "@/lib/config";
import { usePoll } from "@/lib/use-poll";
import { formatDateTime, formatKzt, formatTime, formatZec, shortAddress } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PublicShell } from "@/components/shell/public-shell";
import { GlassCard } from "@/components/primitives/glass-card";
import { CountUpZec } from "@/components/primitives/count-up";
import { QrCode } from "@/components/primitives/qr-code";
import { CopyField } from "@/components/primitives/copy-field";
import { StatusDot } from "@/components/primitives/stepper";
import { Logo, Pill } from "@/components/primitives/logo";
import { ErrorCard, PageSkeleton } from "@/components/primitives/page-skeleton";
import { Button } from "@/components/ui/button";
import { DealMoment } from "./deal-moment";

/** api-contract §4 (+ `verified` and `in_progress`, which also move on by themselves). */
const LIVE: ReadonlySet<DealStatus> = new Set([
  "awaiting_payment", "funded", "awaiting_transfer", "verified", "releasing", "refunding", "in_progress",
]);

export function DealPage({ token }: { token: string }) {
  const load = useCallback(() => api.getDeal(token), [token]);
  const { data: deal, error, loading, refresh } = usePoll(load, (d) => LIVE.has(d.status));

  if (loading && !deal) return <PageSkeleton />;
  if (!deal) {
    return error?.code === "not_found" ? (
      <ErrorCard title="This deal link doesn't work" body="Each side gets its own link from the bot. Open /deals in the bot to find yours." />
    ) : (
      <ErrorCard
        title="Can't load the deal"
        body={error?.message ?? "Please try again."}
        action={<Button variant="outline" onClick={() => void refresh()} className="justify-self-center"><RotateCcw aria-hidden /> Try again</Button>}
      />
    );
  }

  const role = deal.role === "buyer" ? "Buyer" : "Seller";
  return (
    <PublicShell
      flags={deal}
      brand={<Logo label="Kepil" suffix={<span className="font-mono text-sm text-ink-3">#{deal.id}</span>} />}
      right={<Pill>{role} · {deal.testnet ? "Testnet" : "Mainnet"}</Pill>}
    >
      {error && <p role="status" className="rounded-xl border border-dashed border-warn/50 px-3 py-2 text-xs text-warn">Connection lost. Retrying…</p>}

      {deal.status === "awaiting_payment" && deal.role === "buyer" ? (
        <>
          <Terms deal={deal} />
          <PayIn deal={deal} />
        </>
      ) : (
        <>
          <StatusHero deal={deal} />
          <NextStep deal={deal} />
          <Terms deal={deal} compact />
        </>
      )}

      <DemoControls token={token} deal={deal} refresh={refresh} />
      <Timeline deal={deal} />
      <MyAddress deal={deal} />

      <p className="flex gap-2 rounded-xl border border-dashed border-stroke-strong px-3 py-2.5 text-xs text-ink-2">
        <Info className="mt-px size-3.5 shrink-0" aria-hidden />
        <span>
          {deal.testnet ? "Testnet demo. " : ""}Kepil holds the money until the deal ends. If the seller misses the deadline, the buyer gets it back automatically. Neither side sees the other&apos;s wallet.
        </span>
      </p>
    </PublicShell>
  );
}

// ------------------------------------------------------------------ terms

const CHECK_LABEL: Record<DealDTO["terms"]["acceptance"], string> = {
  bot_owner_check: "Bot checks the owner",
  bot_username_check: "Bot checks the username",
  buyer_confirms: "Buyer confirms",
};

function Terms({ deal, compact = false }: { deal: DealDTO; compact?: boolean }) {
  const { terms, asset } = deal;
  return (
    <GlassCard className="grid gap-3 p-4">
      <div>
        <p className="eyebrow">Terms · both sides agreed</p>
        <p className={cn("mt-1.5 font-serif leading-[1.15]", compact ? "text-lg" : "text-[22px]")}>{terms.what}</p>
      </div>
      {asset && (
        <div className="grid gap-2">
          <div className="flex items-center gap-2.5">
            <span className="grid size-[38px] shrink-0 place-items-center rounded-full border border-stroke bg-glass-strong font-mono text-sm">
              {asset.title.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
            </span>
            <div className="grid min-w-0">
              <span className="truncate font-medium">{asset.title}</span>
              <span className="truncate font-mono text-xs text-ink-3">
                {asset.ref}
                {asset.members !== null && ` · ${asset.members.toLocaleString("ru-KZ")} members`}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-ink-2">
            <Checkmark ok={asset.ownerIsSeller}>Seller is the owner</Checkmark>
            <Checkmark ok={asset.botIsAdmin}>Bot is admin</Checkmark>
          </div>
        </div>
      )}
      <div className="h-px bg-stroke" />
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-2 text-[13.5px]">
        <dt className="text-ink-3">Price</dt>
        <dd className="text-right font-mono num">{formatZec(deal.price.zec, { unit: true })}</dd>
        {!compact && (
          <>
            <dt className="text-ink-3">≈ for information</dt>
            <dd className="text-right font-mono num">{formatKzt(deal.price.kztInfo)}</dd>
          </>
        )}
        <dt className="text-ink-3">Kepil fee</dt>
        <dd className="text-right font-mono num">{formatZec(deal.fee.zec, { unit: true })}</dd>
        <dt className="text-ink-3">Seller gets</dt>
        <dd className="text-right font-mono num">{formatZec(deal.sellerGets.zec, { unit: true })}</dd>
        <dt className="text-ink-3">{terms.kind === "service" ? "Delivery by" : "Seller delivers by"}</dt>
        <dd className="text-right font-mono num">{formatDateTime(terms.deliverBy)}</dd>
        <dt className="text-ink-3">How it&apos;s checked</dt>
        <dd className="text-right">{CHECK_LABEL[terms.acceptance]}</dd>
      </dl>
    </GlassCard>
  );
}

function Checkmark({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", !ok && "text-danger")}>
      {ok ? <Check className="size-3.5" aria-hidden /> : <span aria-hidden>✕</span>}
      {children}
      {!ok && <span className="sr-only">: not confirmed</span>}
    </span>
  );
}

// ------------------------------------------------------------------ buyer pays

function PayIn({ deal }: { deal: DealDTO }) {
  if (!deal.payTo) return null;
  return (
    <GlassCard className="grid gap-3 p-4" spotlight={false}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-medium">Pay into the deal</span>
        {deal.payBy && <span className="rounded-lg bg-glass-strong px-2 py-1 font-mono text-[13px] num">pay by {formatTime(deal.payBy)}</span>}
      </div>
      <div className="grid grid-cols-[132px_1fr] items-center gap-3.5 max-[360px]:grid-cols-1">
        <QrCode value={deal.payTo.uri} label={`QR code: pay ${deal.price.zec} ZEC into Kepil deal ${deal.id}`} className="w-[132px] p-2" />
        <div className="grid gap-0.5">
          <span className="text-xs text-ink-3">Send exactly</span>
          <span className="font-mono text-[26px] font-medium num">{formatZec(deal.price.zec)}<small className="ml-1 text-sm text-ink-2">ZEC</small></span>
          <span className="text-sm text-ink-2">memo &ldquo;{deal.payTo.memo}&rdquo;</span>
        </div>
      </div>
      <CopyField label="Deal address (shielded)" value={deal.payTo.address} />
      <CopyField label="Amount" value={deal.price.zec} display={`${deal.price.zec} ZEC`} />
      <CopyField label="Memo" value={deal.payTo.memo} />
      <Button asChild size="xl" className="w-full">
        <a href={deal.payTo.uri}><Wallet aria-hidden /> Open in wallet</a>
      </Button>
      <p className="text-xs text-ink-3">The money goes to this deal&apos;s own address, not to the seller. Kepil holds it until the deal ends.</p>
    </GlassCard>
  );
}

// ------------------------------------------------------------------ status hero

function StatusHero({ deal }: { deal: DealDTO }) {
  const s = deal.status;
  const seller = deal.role === "seller";
  let badge: { text: string; tone: "gold" | "muted" | "warn" | "danger" } = { text: "", tone: "muted" };
  let amount: { zec: string; gold: boolean } | null = null;
  let caption = "";

  switch (s) {
    case "awaiting_payment":
      badge = { text: "Waiting for payment", tone: "muted" };
      caption = deal.payBy ? `The buyer pays by ${formatDateTime(deal.payBy)}. Don't hand anything over yet.` : "Waiting for the buyer to pay.";
      break;
    case "funded":
    case "awaiting_transfer":
    case "in_progress":
    case "delivered":
    case "verified":
      badge = { text: s === "verified" ? "Checked · paying out" : "Money held", tone: "muted" };
      amount = { zec: deal.funded.zec, gold: false };
      caption = seller
        ? `Kepil holds it until the deal ends. You'll get ${formatZec(deal.sellerGets.zec)} ZEC.`
        : "Kepil holds your money. The seller is paid only when the deal is done.";
      if (s === "funded" && deal.spendableInBlocks) caption += ` Can be paid out in ~${deal.spendableInBlocks} blocks.`;
      break;
    case "releasing":
      badge = { text: "Paying out", tone: "muted" };
      amount = { zec: deal.sellerGets.zec, gold: false };
      caption = seller ? "Sent to your wallet. Waiting for the block." : "The seller is being paid.";
      break;
    case "released":
      badge = { text: "Released", tone: "gold" };
      amount = seller ? { zec: deal.payout?.zec ?? deal.sellerGets.zec, gold: true } : { zec: deal.price.zec, gold: false };
      caption = seller ? `Sent to your wallet · memo "Kepil #${deal.id} released"` : "Deal done. The seller has been paid.";
      break;
    case "refunding":
      badge = { text: "Refunding", tone: "warn" };
      amount = { zec: deal.funded.zec, gold: false };
      caption = seller ? "The deadline passed, so the money goes back to the buyer." : "Your money is on its way back.";
      break;
    case "refunded":
      badge = { text: seller ? "Refunded to the buyer" : "Refunded to you", tone: "muted" };
      amount = { zec: deal.payout?.zec ?? deal.funded.zec, gold: false };
      caption = seller ? "The deal ended without a transfer." : "The full amount came back to your refund address.";
      break;
    case "disputed":
      badge = { text: "Under review", tone: "warn" };
      amount = { zec: deal.funded.zec, gold: false };
      caption = "Someone reported a problem. The money stays held while the operator looks at both sides.";
      break;
    case "offered":
      badge = { text: "Offered", tone: "muted" };
      caption = "Accept the terms in the bot to start the deal.";
      break;
    case "expired":
      badge = { text: "Expired", tone: "muted" };
      caption = "The buyer didn't pay in time. Nothing was charged.";
      break;
    case "cancelled":
      badge = { text: "Cancelled", tone: "muted" };
      caption = "This deal was cancelled before any payment.";
      break;
  }

  return (
    <GlassCard className="grid justify-items-center gap-2 px-4 py-5 text-center">
      <DealMoment status={s} role={deal.role} />
      <span
        className={cn(
          "mt-1 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 font-mono text-[11px] leading-none tracking-[0.06em] uppercase",
          badge.tone === "gold" && "border-gold bg-gold-soft text-gold-ink",
          badge.tone === "muted" && "border-stroke-strong text-ink-2",
          badge.tone === "warn" && "border-warn text-warn",
          badge.tone === "danger" && "border-danger text-danger",
        )}
      >
        {badge.text}
      </span>
      {amount && (
        <CountUpZec
          key={`${s}-${amount.zec}`}
          zec={amount.zec}
          className={cn("font-mono text-[32px] leading-tight font-medium num", amount.gold && "text-gold-ink")}
        />
      )}
      <p className="max-w-[34ch] text-[13px] text-ink-2">{caption}</p>
    </GlassCard>
  );
}

// ------------------------------------------------------------------ what to do next

function NextStep({ deal }: { deal: DealDTO }) {
  const { status: s, role, terms } = deal;
  if (s === "awaiting_transfer" && terms.kind !== "service") {
    if (role === "buyer") {
      return (
        <Callout title="The seller is transferring it to you">
          Telegram will ask you to accept {terms.assetRef ?? "the channel"}. The bot checks the new owner every 30 seconds and releases the money once it&apos;s you.
          <Deadline iso={terms.deliverBy} />
        </Callout>
      );
    }
    return (
      <GlassCard className="grid gap-3 p-4" spotlight={false}>
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-medium">Now transfer the {terms.kind === "tg_username" ? "username" : "channel"}</span>
          <span className="shrink-0 rounded-lg bg-glass-strong px-2 py-1 font-mono text-[12.5px] whitespace-nowrap num">by {formatDateTime(terms.deliverBy)}</span>
        </div>
        <ol className="grid gap-2.5 text-[13.5px] [counter-reset:s]">
          {(terms.kind === "tg_username"
            ? [
                ["Free the username in your Telegram settings", "The buyer sets it right after; the bot watches for it."],
                ["Tell the buyer in the chat that it's free", "Do it in one go so nobody else takes it."],
              ]
            : [
                [`Open ${terms.assetRef ?? "the channel"} → Manage → Administrators`, "Keep the @username as it is: the bot checks it too."],
                ["Add the buyer as an admin", "The bot sent you their @ in the chat."],
                ["Tap the buyer → Transfer channel ownership", "Telegram asks for your two-step password."],
                ["Leave the channel, or ask the buyer to dismiss you", "Kepil pays you only once you are no longer an admin."],
              ]
          ).map(([a, b]) => (
            <li key={a} className="grid grid-cols-[22px_1fr] gap-2.5 [counter-increment:s] before:grid before:size-[22px] before:place-items-center before:rounded-full before:border before:border-stroke-strong before:font-mono before:text-[11px] before:text-ink-2 before:content-[counter(s)]">
              <div>
                {a}
                <span className="block text-[12.5px] text-ink-3">{b}</span>
              </div>
            </li>
          ))}
        </ol>
        <div className="h-px bg-stroke" />
        <p className="flex items-center gap-2 text-[13px] text-ink-2"><StatusDot tone="live" /> Bot checks every 10 s</p>
      </GlassCard>
    );
  }
  if (s === "in_progress") {
    return role === "seller" ? (
      <Callout title="Do the work">When it&apos;s ready, send it in the bot chat and press &ldquo;Delivered&rdquo;.<Deadline iso={terms.deliverBy} /></Callout>
    ) : (
      <Callout title="The seller is working on it">You&apos;ll get a message in the bot when it&apos;s delivered.<Deadline iso={terms.deliverBy} /></Callout>
    );
  }
  if (s === "delivered") {
    return role === "buyer" ? (
      <Callout title="Check the work">
        If it&apos;s right, press &ldquo;Received, all good&rdquo; in the bot. If something is wrong, press &ldquo;Problem&rdquo;.
        {deal.acceptBy && <span className="mt-1 block text-warn">If you do nothing by {formatDateTime(deal.acceptBy)}, the money goes to the seller.</span>}
      </Callout>
    ) : (
      <Callout title="Waiting for the buyer">
        {deal.acceptBy ? `The buyer has until ${formatDateTime(deal.acceptBy)} to accept. After that you're paid automatically.` : "Waiting for the buyer to accept."}
      </Callout>
    );
  }
  if (s === "disputed") {
    return <Callout title="What happens now">The operator reads the terms and both messages, then releases or refunds. You&apos;ll hear from the bot.</Callout>;
  }
  return null;
}

function Callout({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <GlassCard className="grid gap-1.5 p-4 text-[13.5px] text-ink-2" spotlight={false}>
      <p className="font-medium text-ink">{title}</p>
      <div>{children}</div>
    </GlassCard>
  );
}

function Deadline({ iso }: { iso: string }) {
  return <span className="mt-1 block font-mono text-xs text-ink-3">Deadline: {formatDateTime(iso)}</span>;
}

// ------------------------------------------------------------------ timeline

function eventLabel(e: DealEventDTO, deal: DealDTO): string {
  const me = deal.role;
  switch (e.type) {
    case "offered": return me === "seller" ? "You offered the deal" : "Offered by the seller";
    case "accepted": return me === "buyer" ? "You accepted" : "Buyer accepted";
    case "payment_seen": return me === "buyer" ? "Your payment seen" : "Buyer paid";
    case "funded": return "Held by Kepil";
    case "owner_checked": return "Ownership moved";
    case "delivered": return "Seller delivered";
    case "buyer_accepted": return "Buyer accepted the work";
    case "auto_accepted": return "Accepted automatically";
    case "disputed": return "Problem reported";
    case "release_sent": return "Payout sent";
    case "released": return me === "seller" ? "Released to you" : "Released to the seller";
    case "refund_sent": return "Refund sent";
    case "refunded": return me === "buyer" ? "Refunded to you" : "Refunded to the buyer";
    case "expired": return "Deadline passed";
    case "cancelled": return "Cancelled";
  }
}

/** Steps still to come, greyed out, so people see the whole path. */
function upcoming(deal: DealDTO): string[] {
  const done = new Set(deal.timeline.map((e) => e.type));
  if (["released", "refunded", "cancelled", "expired"].includes(deal.status)) return [];
  const path: [DealEventDTO["type"], string][] =
    deal.terms.kind === "service"
      ? [["funded", "Held by Kepil"], ["delivered", "Seller delivers"], ["buyer_accepted", "Buyer accepts"], ["released", "Released to the seller"]]
      : [["funded", "Held by Kepil"], ["owner_checked", "Ownership moved"], ["released", deal.role === "seller" ? "Released to you" : "Released to the seller"]];
  return path.filter(([t]) => !done.has(t) && !(t === "buyer_accepted" && done.has("auto_accepted"))).map(([, l]) => l);
}

function Timeline({ deal }: { deal: DealDTO }) {
  const next = upcoming(deal);
  return (
    <GlassCard className="p-4" spotlight={false}>
      <ol className="grid">
        {deal.timeline.map((e, i) => {
          const gold = e.type === "released" || e.type === "refunded";
          return (
            <li key={`${e.type}-${i}`} className="relative grid grid-cols-[18px_1fr_auto] gap-x-2.5 pb-3.5 text-[13.5px] before:absolute before:top-4 before:-bottom-0.5 before:left-2 before:w-px before:bg-stroke last:before:hidden">
              <span className={cn("z-10 grid size-[17px] place-items-center rounded-full border", gold ? "border-gold bg-gold text-black" : "border-ink bg-ink text-background")}>
                <Check className="size-2.5" strokeWidth={3} aria-hidden />
              </span>
              <span>
                {eventLabel(e, deal)}
                {e.note && <span className="block text-xs text-ink-3">{e.note}</span>}
              </span>
              <time dateTime={e.at} className="font-mono text-xs text-ink-3">{formatTime(e.at)}</time>
              {e.txid && (
                <span className="col-span-2 col-start-2 truncate font-mono text-[11.5px] text-ink-3" title={e.txid}>
                  txid {e.txid}
                </span>
              )}
            </li>
          );
        })}
        {next.map((label, i) => (
          <li key={label} className="relative grid grid-cols-[18px_1fr_auto] gap-x-2.5 pb-3.5 text-[13.5px] text-ink-3 before:absolute before:top-4 before:-bottom-0.5 before:left-2 before:w-px before:bg-stroke last:pb-0 last:before:hidden">
            <span className="z-10 grid size-[17px] place-items-center rounded-full border border-stroke-strong bg-background">
              {i === 0 && LIVE.has(deal.status) && <StatusDot tone="live" className="size-[7px]" />}
            </span>
            <span className={cn(i === 0 && LIVE.has(deal.status) && "text-ink")}>{label}</span>
            <span />
          </li>
        ))}
      </ol>
    </GlassCard>
  );
}

// ------------------------------------------------------------------ own address only

function MyAddress({ deal }: { deal: DealDTO }) {
  if (!deal.myAddress) return null;
  const label = deal.role === "seller" ? "Your payout address" : "Your refund address";
  return (
    <div className="grid gap-1 px-1 text-xs text-ink-3">
      <span>
        {label}: <span className="font-mono text-ink-2" title={deal.myAddress}>{shortAddress(deal.myAddress)}</span>
      </span>
      <span>Only you see this. The other side never sees your wallet.</span>
    </div>
  );
}

// ------------------------------------------------------------------ demo

function DemoControls({ token, deal, refresh }: { token: string; deal: DealDTO; refresh: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  if (!deal.demo && !USE_MOCKS) return null;
  const step = deal.status === "awaiting_payment" ? "payment" : deal.status === "awaiting_transfer" ? "transfer" : null;
  if (!step) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-stroke-strong p-3">
      <span className="w-full text-xs text-ink-3">Demo only (F-DEAL-14): nothing real is sent or transferred.</span>
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await api.simulateDeal(token, step);
            await refresh();
          } catch {
            toast.error("Simulation failed.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {step === "payment" ? "Simulate payment" : "Simulate ownership transfer"}
      </Button>
    </div>
  );
}
