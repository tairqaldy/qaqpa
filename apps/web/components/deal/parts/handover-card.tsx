"use client";

// The deal page's state card while Kepil holds a channel or username sale's money (flow spec §4.6, D15, W43; job D5).
// Pure: props in, UI out. Renders for `view.card === "handover"` (status awaiting_transfer, reached at 3 confirmations).
//
//   Seller, a channel sale                     Buyer, a channel sale
//   [Lock] Kepil holds {funded} {unit}         [Lock] Kepil holds {funded} {unit}
//   Hand over {@channel}                       The seller hands over {@channel}
//   1  Add the buyer as an admin               They do it by {date}. The bot checks every 10 seconds that you own the
//   2  Transfer Channel Ownership (2FA)        channel, the bot is still an admin, the username is unchanged and the
//   3  Keep @atd_zcash_bot and the username    seller has left the admins. Then Kepil pays the seller.
//   4  Remove yourself from the admins         [Info] No other admin may remain, bots included …
//   [Info] the two-step verification rule
//
// No bot button on either side: the bot checks the channel by itself every 10 seconds (verifyDeals). A username sale
// (not offered by the bot; the card exists so an unexpected DTO still renders) gets one line per side.
// Step 4 and the buyer's admin line follow the release rule in packages/core/src/deals.ts (`otherAdmins`): Kepil pays
// only when no admin is left but the buyer and the bot. The deposit line (W43) sits under the card (HeldFrame).

import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { BOT_HANDLE } from "@/components/content/links";
import { DealDate, HeldFrame, HeldRise, Ref, type HeldPartProps } from "@/components/deal/parts/held-card";
import { useT } from "@/lib/i18n";
import { dealHeld } from "@/lib/i18n/flow/deal-held";
import { fillTemplate } from "@/lib/i18n/flow/pass-status";

type StepKey = "s1" | "s2" | "s3" | "s4";
const STEPS: readonly StepKey[] = ["s1", "s2", "s3", "s4"];

export function HandoverCard(props: HeldPartProps) {
  const { deal, view } = props;
  if (view.card !== "handover" && !(view.card === "held" && view.transfer)) return null;
  const username = deal.terms.kind === "tg_username";
  if (deal.role === "seller") return username ? <SellerUsername {...props} /> : <SellerChannel {...props} />;
  return username ? <BuyerUsername {...props} /> : <BuyerChannel {...props} />;
}

/** The @username as a node (in a title it keeps the heading's weight), or null when the DTO has none. */
function assetOf(deal: HeldPartProps["deal"], inTitle = false) {
  const ref = deal.terms.assetRef?.trim();
  if (!ref) return null;
  return inTitle ? <span className="[overflow-wrap:anywhere]">{ref}</span> : <Ref>{ref}</Ref>;
}

function Note({ children, slot }: { children: ReactNode; slot: string }) {
  return (
    <p data-slot={slot} className="flex min-w-0 items-start gap-2 text-small text-pretty">
      <Info aria-hidden className="mt-[0.2em] size-3.5 shrink-0" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

function SellerChannel({ deal, enter, withChip, headingAs, className }: HeldPartProps) {
  const t = useT(dealHeld);
  const asset = assetOf(deal);
  const bot = <Ref>{BOT_HANDLE}</Ref>;
  const fallback = <Ref>{t("handover.fallback.channel")}</Ref>;
  const title = asset ? fillTemplate(t("handover.seller.title"), { asset: assetOf(deal, true) }) : t("handover.seller.titleNoRef.channel");
  const text = (k: StepKey) => {
    if (k === "s3" && !asset) return fillTemplate(t("handover.seller.steps.s3NoRef"), { bot });
    return fillTemplate(t(`handover.seller.steps.${k}`), { asset: asset ?? fallback, bot });
  };
  return (
    <HeldFrame deal={deal} card="handover" title={title} enter={enter} withChip={withChip} headingAs={headingAs} className={className}>
      <ol role="list" aria-label={t("handover.seller.stepsLabel")} data-slot="handover-steps" className="mt-4 grid min-w-0 gap-3">
        {STEPS.map((k, n) => (
          <HeldRise
            as="li"
            key={k}
            i={2 + n}
            data-step={n + 1}
            className="grid min-w-0 grid-cols-[1.75rem_minmax(0,1fr)] items-start gap-3 text-body text-ink"
          >
            <span
              aria-hidden
              className="inline-flex size-7 items-center justify-center rounded-full border border-stroke-strong text-small font-medium text-ink tabular-nums"
            >
              {n + 1}
            </span>
            <span className="min-w-0 pt-0.5 text-pretty break-words">{text(k)}</span>
          </HeldRise>
        ))}
      </ol>
      <HeldRise i={5} className="mt-4">
        <Note slot="handover-2fa">{t("handover.seller.twoFa")}</Note>
      </HeldRise>
    </HeldFrame>
  );
}

function SellerUsername({ deal, now, enter, withChip, headingAs, className }: HeldPartProps) {
  const t = useT(dealHeld);
  const asset = assetOf(deal);
  const title = asset ? fillTemplate(t("handover.seller.title"), { asset: assetOf(deal, true) }) : t("handover.seller.titleNoRef.username");
  return (
    <HeldFrame deal={deal} card="handover" title={title} enter={enter} withChip={withChip} headingAs={headingAs} className={className}>
      <HeldRise i={2} className="mt-2">
        <p className="prose-width text-body text-pretty text-ink-2">
          {fillTemplate(t("handover.seller.username"), {
            asset: asset ?? <Ref>{t("handover.fallback.username")}</Ref>,
            deliverBy: <DealDate at={deal.terms.deliverBy} now={now} />,
          })}
        </p>
      </HeldRise>
    </HeldFrame>
  );
}

function BuyerChannel({ deal, now, enter, withChip, headingAs, className }: HeldPartProps) {
  const t = useT(dealHeld);
  const asset = assetOf(deal);
  const title = asset ? fillTemplate(t("handover.buyer.title"), { asset: assetOf(deal, true) }) : t("handover.buyer.titleNoRef.channel");
  return (
    <HeldFrame deal={deal} card="handover" title={title} enter={enter} withChip={withChip} headingAs={headingAs} className={className}>
      <HeldRise i={2} className="mt-2">
        <p data-slot="handover-checks" className="prose-width text-body text-pretty text-ink-2">
          {fillTemplate(t("handover.buyer.body"), { deliverBy: <DealDate at={deal.terms.deliverBy} now={now} /> })}
        </p>
      </HeldRise>
      <HeldRise i={3} className="mt-4">
        <Note slot="handover-admins">{fillTemplate(t("handover.buyer.admins"), { bot: <Ref>{BOT_HANDLE}</Ref> })}</Note>
      </HeldRise>
    </HeldFrame>
  );
}

function BuyerUsername({ deal, now, enter, withChip, headingAs, className }: HeldPartProps) {
  const t = useT(dealHeld);
  const asset = assetOf(deal);
  const title = asset ? fillTemplate(t("handover.buyer.title"), { asset: assetOf(deal, true) }) : t("handover.buyer.titleNoRef.username");
  return (
    <HeldFrame deal={deal} card="handover" title={title} enter={enter} withChip={withChip} headingAs={headingAs} className={className}>
      <HeldRise i={2} className="mt-2">
        <p className="prose-width text-body text-pretty text-ink-2">
          {fillTemplate(t("handover.buyer.username"), {
            asset: asset ?? <Ref>{t("handover.fallback.username")}</Ref>,
            deliverBy: <DealDate at={deal.terms.deliverBy} now={now} />,
          })}
        </p>
      </HeldRise>
    </HeldFrame>
  );
}
