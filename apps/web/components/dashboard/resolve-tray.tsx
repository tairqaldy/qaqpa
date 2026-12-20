"use client";

// The operator's confirm tray for a Kepil deal (flow spec §6.6; job B5). Every decision opens here first: the row's
// "Release to seller", "Refund buyer" and "Retry payout" never POST on their own. The tray is the shared Tray (a
// bottom sheet below 768 px, a 480 px dialog from there), and its one primary button is a StatefulButton that sends
// POST /api/admin/deals/:id/resolve through the caller (useAdminApi().post.resolveDeal live; the fixtures in the
// sample and in previews), shows "Sent" for 1200 ms, then closes.
//   release  "Release {price − fee} {unit} to the seller of Kepil #{id}?": what the seller gets is price − fee
//            (packages/core/src/deals.ts runPayouts); the facts list shows price, Kepil fee and that amount.
//   refund   "Refund Kepil #{id} to the buyer?": the buyer gets back what they paid less the network fee, and Kepil
//            keeps no fee (startRefund). The amount paid isn't in the admin row, so it is said in words.
//   retry    "Retry the payout of Kepil #{id}?" with "Check the escrow wallet before you send it again." (resolveDispute
//            refuses unless the payout is marked failed; the deals page offers it only on a failed payout).
//   abandon  "Mark the payout of Kepil #{id} as failed?" (abandon_payout, deals.ts abandonUnminedPayout): only for a sent
//            payout still unmined 3 hours later; the facts show its transaction, and the body says what happens if the
//            old transaction is mined after all (the deal is paid twice, and the server logs it).
// Release and refund carry "Read both sides in the bot first." with a link to the bot, and the confirmations line
// (10, or 3 on the demo server: `confs`).
// When the escrow wallet holds less than the open deals, the tray says so before the button. A refusal shows inline
// under the facts, in red with an icon (contract: errors are red, never colour alone), and the tray stays open;
// "This deal is not disputed" offers "Reload the list". Server refusals are matched by their English words
// (resolveDispute's AppError texts) so RU and KK readers get their own sentence.

import { useState } from "react";
import { AlertCircle, AlertTriangle, ArrowUpRight, MessagesSquare, SearchCheck } from "lucide-react";
import { BOT_URL } from "@/components/content/links";
import { useCoinUnit } from "@/components/primitives/network";
import { StatefulButton } from "@/components/primitives/stateful-button";
import { Tray } from "@/components/primitives/tray";
import { shortTxid } from "@/components/primitives/txid-chip";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import type { HealthDTO } from "@/lib/dto";
import { formatZec, zatToZec } from "@/lib/format";
import { SPEND_CONFS } from "@/lib/flow/deal-view";
import { zecToZat } from "@/lib/flow/status";
import { plural, useT } from "@/lib/i18n";
import { common } from "@/lib/i18n/common";
import { dashDeals } from "@/lib/i18n/flow/dash-deals";
import type { AdminDealRow } from "@/lib/view-types";
import { cn } from "@/lib/utils";

/** The decisions this tray confirms: a dispute's release or refund, a failed payout's retry, a stuck payout's abandon. */
export type ResolveKind = "release" | "refund" | "retry_payout" | "abandon_payout";

export interface ResolveTarget {
  deal: AdminDealRow;
  action: ResolveKind;
}

export interface ResolveTrayProps {
  /** The deal and the decision to confirm; null closes the tray. */
  target: ResolveTarget | null;
  onClose: () => void;
  /** Sends the decision. Resolve when the server took it; reject with the ApiError when it refused. */
  onConfirm: (id: number, action: ResolveKind) => Promise<void>;
  /** health.escrow, for the "holds less than the open deals" line; undefined while unknown. */
  escrow?: HealthDTO["escrow"];
  /** "Reload the list" after the server says the deal moved on. */
  onReload?: () => void;
  /** The deposit confirmations a payout waits for: 10, or 3 on the demo server (lib/flow/deal-view.ts spendConfsOf). */
  confs?: number;
}

/** price − fee, exact (zatoshi), as a ZEC decimal string; null when either isn't a ZEC amount. */
export function sellerGets(deal: Pick<AdminDealRow, "priceZec" | "feeZec">): string | null {
  const price = zecToZat(deal.priceZec);
  const fee = zecToZat(deal.feeZec);
  if (price === null || fee === null || fee > price) return null;
  return zatToZec(String(price - fee));
}

/** The escrow wallet can't cover the money it holds for open deals (spendable < open), exact. */
export function escrowShort(escrow: HealthDTO["escrow"] | undefined): boolean {
  if (!escrow || !escrow.ok) return false;
  const spendable = zecToZat(escrow.spendableZec);
  const open = zecToZat(escrow.openDealsZec);
  return spendable !== null && open !== null && spendable < open;
}

type ErrorKey = "notDisputed" | "notFunded" | "noRefund" | "noFailed" | "notFound" | "notSent" | "tooSoon" | "mined" | "changed";
/** The refusals after which the list is out of date: the tray offers "Reload the list". */
const RELOAD: ReadonlySet<ErrorKey> = new Set<ErrorKey>(["notDisputed", "noFailed", "notSent", "mined", "changed"]);

/** The server's refusal → a sentence in the reader's language (and whether "Reload the list" helps). */
function refusal(e: unknown): { key: ErrorKey } | { common: "error.rateLimited" | "error.network" | "error.generic" } {
  if (e instanceof ApiError) {
    const m = e.message.toLowerCase();
    if (e.code === "not_found") return { key: "notFound" };
    if (e.code === "rate_limited") return { common: "error.rateLimited" };
    if (e.code === "unavailable" && e.status === 0) return { common: "error.network" };
    if (m.includes("not disputed")) return { key: "notDisputed" };
    if (m.includes("not fully funded")) return { key: "notFunded" };
    if (m.includes("refund address") || m.includes("nothing to refund")) return { key: "noRefund" };
    if (m.includes("no failed payout")) return { key: "noFailed" };
    // abandonUnminedPayout's words; "no sent payout … mined" and "hours unmined" before "is mined".
    if (m.includes("no sent payout")) return { key: "notSent" };
    if (m.includes("hours unmined")) return { key: "tooSoon" };
    if (m.includes("is mined")) return { key: "mined" };
    if (m.includes("changed meanwhile")) return { key: "changed" };
  }
  return { common: "error.generic" };
}

function Fact({ label, children, strong = false }: { label: string; children: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 py-2.5">
      <dt className="text-small text-ink-2">{label}</dt>
      <dd className={cn("text-right text-body tabular-nums [overflow-wrap:anywhere]", strong ? "font-medium text-ink" : "text-ink")}>{children}</dd>
    </div>
  );
}

/** One quiet line on glass-strong: an icon and words (the attention look, no hue). */
function Note({ icon: Icon, children, className }: { icon: typeof AlertCircle; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start gap-2.5 rounded-control border border-stroke bg-glass-strong px-3.5 py-3 text-small text-ink", className)}>
      <Icon aria-hidden className="mt-px size-4 shrink-0" strokeWidth={1.75} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function ResolveTray({ target, onClose, onConfirm, escrow, onReload, confs = SPEND_CONFS }: ResolveTrayProps) {
  const t = useT(dashDeals);
  const tc = useT(common);
  const unit = useCoinUnit();
  // The last target stays on screen while the tray slides away.
  const [shown, setShown] = useState<ResolveTarget | null>(target);
  const [error, setError] = useState<ReturnType<typeof refusal> | null>(null);
  if (target && target !== shown) {
    setShown(target);
    setError(null);
  }
  if (!shown) return null;

  const { deal, action } = shown;
  const id = deal.id;
  const money = (zec: string) => formatZec(zec, { unit });
  const toSeller = sellerGets(deal);
  const kind = t(`kinds.${deal.kind}`);
  const txid = action === "abandon_payout" ? (deal.payout?.txid ?? null) : null;
  const confsPhrase = plural(t.lang, confs, {
    one: t("confs.one", { n: confs }),
    few: t("confs.few", { n: confs }),
    many: t("confs.many", { n: confs }),
    other: t("confs.other", { n: confs }),
  });

  const title =
    action === "release"
      ? t("tray.releaseTitle", { amount: toSeller === null ? money(deal.priceZec) : money(toSeller), id })
      : action === "refund"
        ? t("tray.refundTitle", { id })
        : action === "retry_payout"
          ? t("tray.retryTitle", { id })
          : t("tray.abandonTitle", { id });

  const confirm =
    action === "release"
      ? t("tray.confirm.release")
      : action === "refund"
        ? t("tray.confirm.refund")
        : action === "retry_payout"
          ? t("tray.confirm.retry")
          : t("tray.confirm.abandon");
  const errorText = error ? ("key" in error ? t(`tray.errors.${error.key}`, { id }) : tc(error.common)) : null;

  return (
    <Tray
      open={target !== null}
      onOpenChange={(open) => !open && onClose()}
      title={title}
      footer={
        <div className="flex w-full flex-col-reverse gap-3 md:w-auto md:flex-row md:justify-end">
          <Button variant="ghost" className="w-full md:w-auto" onClick={onClose}>
            {t("tray.cancel")}
          </Button>
          <StatefulButton
            variant="primary"
            className="w-full md:w-auto"
            label={confirm}
            doneLabel={t("tray.done")}
            doneAnnouncement={t("tray.doneSaid", { id })}
            onAction={async () => {
              setError(null);
              await onConfirm(id, action);
            }}
            onError={(e) => setError(refusal(e))}
            onDone={onClose}
          />
        </div>
      }
    >
      <div data-slot="resolve-tray" data-action={action} className="grid gap-4 pt-1">
        {action === "retry_payout" ? (
          <Note icon={AlertCircle}>{t("tray.retryLine")}</Note>
        ) : action === "abandon_payout" ? (
          <Note icon={SearchCheck}>{t("tray.abandonLine")}</Note>
        ) : (
          <Note icon={MessagesSquare}>
            <p>{t("tray.readFirst")}</p>
            <a
              href={BOT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="-mx-1 mt-0.5 inline-flex min-h-11 items-center gap-1 rounded-chip px-1 font-medium text-ink underline decoration-stroke-strong underline-offset-4 outline-none hover:decoration-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-(--focus) md:min-h-8"
            >
              {t("openBot")}
              <ArrowUpRight aria-hidden className="size-3.5" />
            </a>
          </Note>
        )}

        <dl className="divide-y divide-stroke rounded-card border border-stroke px-4">
          <Fact label={t("tray.facts.deal")}>{`${t("row.title", { id })} · ${kind}`}</Fact>
          <Fact label={t("tray.facts.price")}>{money(deal.priceZec)}</Fact>
          {txid && (
            <Fact label={t("tray.facts.txid")}>
              <span title={txid} className="font-mono text-small [font-variant-ligatures:none]">
                {shortTxid(txid)}
              </span>
            </Fact>
          )}
          {action === "release" && (
            <>
              <Fact label={t("tray.facts.fee")}>{money(deal.feeZec)}</Fact>
              {toSeller !== null && (
                <Fact label={t("tray.facts.toSeller")} strong>
                  {money(toSeller)}
                </Fact>
              )}
            </>
          )}
          {action === "refund" && (
            <>
              <Fact label={t("tray.facts.toBuyer")} strong>
                <span className="text-small">{t("tray.facts.toBuyerValue")}</span>
              </Fact>
              <Fact label={t("tray.facts.fee")}>
                <span className="text-small">{t("tray.facts.noFee")}</span>
              </Fact>
            </>
          )}
        </dl>

        <p className="text-body text-pretty text-ink-2">
          {action === "retry_payout" ? t("tray.retryBody") : action === "abandon_payout" ? t("tray.abandonBody") : t("tray.body", { confs: confsPhrase })}
        </p>

        {action !== "abandon_payout" && escrowShort(escrow) && escrow && (
          <Note icon={AlertCircle}>{t("escrow.short", { spendable: money(escrow.spendableZec), open: money(escrow.openDealsZec) })}</Note>
        )}

        {errorText && (
          <div role="alert" className="grid gap-1 text-small text-danger">
            <p className="flex items-start gap-2">
              <AlertTriangle aria-hidden className="mt-px size-4 shrink-0" strokeWidth={1.75} />
              <span>{errorText}</span>
            </p>
            {error && "key" in error && RELOAD.has(error.key) && onReload && (
              <Button
                variant="ghost"
                size="sm"
                className="ml-4 justify-self-start text-ink"
                onClick={() => {
                  onReload();
                  onClose();
                }}
              >
                {t("tray.reload")}
              </Button>
            )}
          </div>
        )}
      </div>
    </Tray>
  );
}
