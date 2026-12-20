"use client";

// The terms of a Kepil deal in the Mini App (.loop/web/miniapp-spec.md §1.2 `deal`): what, price (with tenge for
// information), Kepil fee, what the seller gets, and the dates. A channel deal adds the asset snapshot (title,
// members, owner and admin checks). Pure: props in, UI out, the clock from `now`.

import { Check, CircleDashed } from "lucide-react";
import { Money, Tenge } from "@/components/primitives/money";
import { clockDateTime } from "@/lib/flow/time";
import { groupDigits } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";
import type { TgDealDetailDTO } from "@/lib/tg/types";
import { cn } from "@/lib/utils";

function Row({ label, children, stack = false }: { label: string; children: React.ReactNode; stack?: boolean }) {
  return (
    <div className={cn("grid min-w-0 gap-x-4 gap-y-1 px-4 py-3", stack ? "grid-cols-1" : "grid-cols-[minmax(0,auto)_minmax(0,1fr)] items-baseline")}>
      <dt className="text-small text-ink-2">{label}</dt>
      <dd className={cn("min-w-0 text-body text-ink", !stack && "justify-self-end text-right")}>{children}</dd>
    </div>
  );
}

export function DealTerms({ deal, now, title }: { deal: TgDealDetailDTO; now: number; title?: string }) {
  const t = useT(tg);
  const date = (iso: string) => clockDateTime(iso, t.lang, now);
  const sameAsTitle = title !== undefined && title.trim().toLowerCase() === deal.terms.what.trim().toLowerCase();
  return (
    <section aria-labelledby="tg-terms" className="grid min-w-0 gap-2">
      <h2 id="tg-terms" className="px-1 text-label tracking-[0.02em] text-ink-2">
        {t("deal.terms.title")}
      </h2>
      <dl className="surface grid min-w-0 divide-y divide-stroke overflow-hidden rounded-card">
        {/* the screen title already is this text; show the row only when it adds something */}
        {!sameAsTitle && (
          <Row label={t("deal.terms.what")} stack>
            <span className="text-pretty">{deal.terms.what}</span>
          </Row>
        )}
        <Row label={t("deal.terms.price")}>
          <span className="inline-grid justify-items-end gap-0.5">
            <Money zec={deal.price.zec} size="md" />
            <Tenge kzt={deal.price.kztInfo} approx className="text-small text-ink-2" />
          </span>
        </Row>
        <Row label={t("deal.terms.fee")}>
          <Money zec={deal.fee.zec} size="sm" className="text-ink" />
        </Row>
        <Row label={t("deal.terms.sellerGets")}>
          <Money zec={deal.sellerGets.zec} size="sm" className="text-ink" />
        </Row>
        <Row label={t("deal.terms.deliverBy")}>
          <time dateTime={deal.terms.deliverBy} className="tabular-nums">
            {date(deal.terms.deliverBy)}
          </time>
        </Row>
        {deal.payBy && deal.status === "awaiting_payment" && (
          <Row label={t("deal.terms.payBy")}>
            <time dateTime={deal.payBy} className="tabular-nums">
              {date(deal.payBy)}
            </time>
          </Row>
        )}
        {deal.acceptBy && (
          <Row label={t("deal.terms.acceptBy")}>
            <time dateTime={deal.acceptBy} className="tabular-nums">
              {date(deal.acceptBy)}
            </time>
          </Row>
        )}
      </dl>
    </section>
  );
}

/** The channel snapshot (F-DEAL-7): title and @ref, members, and the two checks the bot made. */
export function DealAsset({ asset }: { asset: NonNullable<TgDealDetailDTO["asset"]> }) {
  const t = useT(tg);
  const Check1 = asset.ownerIsSeller ? Check : CircleDashed;
  const Check2 = asset.botIsAdmin ? Check : CircleDashed;
  return (
    <section aria-labelledby="tg-asset" className="surface grid min-w-0 gap-3 rounded-card p-4">
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <h2 id="tg-asset" className="min-w-0 truncate text-body font-medium">
          {asset.title} <span className="font-normal text-ink-2">{asset.ref}</span>
        </h2>
        {asset.members !== null && <span className="shrink-0 text-small tabular-nums text-ink-2">{t("deal.asset.members", { n: groupDigits(String(asset.members)) })}</span>}
      </div>
      <ul className="grid gap-1.5 text-small">
        <li className={cn("flex items-center gap-2", asset.ownerIsSeller ? "text-ink" : "text-ink-2")}>
          <Check1 aria-hidden className="size-4 shrink-0" />
          {t(asset.ownerIsSeller ? "deal.asset.owner" : "deal.asset.notOwner")}
        </li>
        <li className={cn("flex items-center gap-2", asset.botIsAdmin ? "text-ink" : "text-ink-2")}>
          <Check2 aria-hidden className="size-4 shrink-0" />
          {t(asset.botIsAdmin ? "deal.asset.admin" : "deal.asset.notAdmin")}
        </li>
      </ul>
    </section>
  );
}
