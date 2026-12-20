"use client";

// Home (.loop/web/miniapp-spec.md §1.2 `home`, §1.3): "Hi, {name}", the creator's card, My passes, My deals and
// Esep for hire. No MainButton. A deal row names what the deal is about; the deals that need you come first and
// carry a dot on their mark. The creator sees no empty "My passes" card. A list still loading shows skeleton rows
// inside its own card; an account with nothing linked (and not the creator) gets the "not linked yet" state.
// Pure: props in, UI out.

import { ArrowRight, ArrowUpRight, BarChart3, FileSpreadsheet, KeyRound, Settings, ShieldCheck, Wallet } from "lucide-react";
import { Money } from "@/components/primitives/money";
import { useCoinUnit } from "@/components/primitives/network";
import { StatusChip } from "@/components/primitives/status-chip";
import { Button } from "@/components/ui/button";
import { clockDate } from "@/lib/flow/time";
import { formatKzt, formatZec, periodLabel } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";
import { setupProgress, type SetupStepId } from "@/lib/tg/setup";
import type { TgCreatorDTO, TgDealItem, TgMeDTO, TgPassItem } from "@/lib/tg/types";
import { cn } from "@/lib/utils";
import { LinkCard, ListGroup, ListRow, RowMark } from "../parts/list-row";
import { SetupChecklist } from "../parts/setup-checklist";

export interface HomeScreenProps {
  me: TgMeDTO;
  passes: TgPassItem[] | null;
  deals: TgDealItem[] | null;
  now: number;
  onPass: (number: number) => void;
  onDeal: (id: number) => void;
  onCreator: () => void;
  onEsep: () => void;
  onBot: () => void;
  /** "Get started" in the Mini App (wallet, test coins, a practice payment): the guide's first step and a card below. */
  onWallet?: () => void;
  /** The creator's own numbers (null for others, or still loading): they drive the set-up checklist. */
  creator?: TgCreatorDTO | null;
  /** The creator copied or shared the join link on this device. */
  linkShared?: boolean;
  onSetupStep?: (id: SetupStepId) => void;
  /** Clients without Telegram's SettingsButton (before 7.0) get a gear here. */
  onSettings?: () => void;
}

/** Deals that are over: they go to the end of the list. */
const FINISHED: ReadonlySet<TgDealItem["status"]> = new Set(["released", "refunded", "cancelled", "expired", "verified"]);

/** Rows per page before a list turns into swipeable pages (four rows fit one phone screen with the header). */
const PAGE = 4;

function SkeletonRows({ n }: { n: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <li key={i} aria-hidden className="flex h-16 items-center gap-3 px-4">
          <span className="block size-9 rounded-full bg-surface-3" />
          <span className="grid flex-1 gap-2">
            <span className="block h-3.5 w-2/5 rounded-chip bg-surface-3" />
            <span className="block h-2.5 w-3/5 rounded-chip bg-surface-3" />
          </span>
        </li>
      ))}
    </>
  );
}

function EmptyLine({ children }: { children: React.ReactNode }) {
  return <li className="px-4 py-4 text-small text-pretty text-ink-2">{children}</li>;
}

/**
 * A deal row's status chip on a narrow row (320 px): it may shrink to the row, and its words end in "…" instead of
 * being cut mid-letter (the words sit in the chip's one aria-hidden span; the screen reader copy stays whole).
 */
const ROW_CHIP =
  "h-5 min-w-0 max-w-full shrink px-1.5 text-[0.6875rem] [&_svg]:size-3 [&>span[aria-hidden]]:block [&>span[aria-hidden]]:min-w-0 [&>span[aria-hidden]]:truncate [&>span[aria-hidden]>*]:mr-1 [&>span[aria-hidden]>*]:inline-block [&>span[aria-hidden]>*]:align-middle";

/** Esep for hire's price per report (the server's DEFAULT_REPORT_PRICE_ZAT), in the network's unit. */
const ESEP_PRICE_ZEC = "0.001";

export function HomeScreen({ me, passes, deals, now, onPass, onDeal, onCreator, onEsep, onBot, onWallet, creator = null, linkShared = false, onSetupStep, onSettings }: HomeScreenProps) {
  const t = useT(tg);
  const unit = useCoinUnit();
  const notLinked = !me.isCreator && me.counts.passes + me.counts.deals === 0 && (passes?.length ?? 0) === 0 && (deals?.length ?? 0) === 0;
  // The creator runs the channel: an empty "My passes" card above her deals says nothing.
  const showPasses = !(me.isCreator && passes !== null && passes.length === 0);
  // Deals that need the viewer first, finished ones last; otherwise the API's order (newest first).
  const rank = (d: TgDealItem) => (d.needsYou ? 0 : FINISHED.has(d.status) ? 2 : 1);
  const sortedDeals = deals ? [...deals].sort((a, b) => rank(a) - rank(b)) : null;

  // A long list becomes pages you swipe, with dots under it; the label shows how many there are in all.
  const pageLabel = (n: number, of: number) => t("home.page", { n, of });
  const listLabel = (label: string, count: number | undefined) =>
    count !== undefined && count > PAGE ? (
      <>
        {label} <span className="tabular-nums text-ink-3">· {count}</span>
      </>
    ) : (
      label
    );

  const passSub = (p: TgPassItem) => {
    if (p.lifetime && (p.status === "active" || p.status === "grace")) return t("home.lifetime");
    if (p.status === "grace" && p.graceEndsAt) return t("home.graceUntil", { date: clockDate(p.graceEndsAt, t.lang, now) });
    if (p.expiresAt && p.status === "active") return t("home.until", { date: clockDate(p.expiresAt, t.lang, now) });
    return null;
  };

  const setup = me.isCreator && creator ? setupProgress(creator, linkShared) : null;
  const plan = creator?.plans[0];
  const priceLine = plan
    ? plan.periodDays === null
      ? t("creator.once", { price: formatKzt(plan.price.kzt, { lang: t.lang }) })
      : t("creator.perPeriod", { price: formatKzt(plan.price.kzt, { lang: t.lang }), period: periodLabel(1, plan.periodDays, t.lang) })
    : null;
  const guide: [string, string, (() => void) | undefined][] = [
    [t("home.guide1"), t("home.guide1Body"), onWallet],
    [t("home.guide2"), t("home.guide2Body"), undefined],
    [t("home.guide3"), t("home.guide3Body"), undefined],
  ];

  const gear = onSettings ? (
    <Button variant="ghost" size="icon" className="-mt-1 -mr-2 rounded-full" aria-label={t("a11y.settings")} onClick={onSettings}>
      <Settings aria-hidden />
    </Button>
  ) : null;

  return (
    <div className="grid min-w-0 gap-6">
      <header className="flex min-w-0 items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <h1 className="text-h2 text-ink">{t("home.hi", { name: me.user.firstName })}</h1>
          <p className="text-small text-ink-2">{t("home.lead")}</p>
          {me.testnet && (
            <span className="mt-1.5 inline-flex h-5 w-fit items-center rounded-full border border-stroke-strong px-2 text-[0.6875rem] font-medium text-ink-2">
              {t("home.testnet")}
            </span>
          )}
        </div>
        {gear}
      </header>

      {setup && !setup.complete && onSetupStep && <SetupChecklist progress={setup} priceLine={priceLine} onStep={onSetupStep} />}

      {me.isCreator && (
        <LinkCard onClick={onCreator} icon={<BarChart3 strokeWidth={1.75} />} title={t("home.creatorTitle")} body={t("home.creatorBody")} />
      )}

      {notLinked ? (
        <section aria-labelledby="tg-guide" className="glass grid min-w-0 gap-4 rounded-card p-4">
          <div className="grid gap-1">
            <h2 id="tg-guide" className="text-h3 text-ink">
              {t("home.guideTitle")}
            </h2>
            <p className="text-small text-ink-2">{t("home.guideLead")}</p>
          </div>
          <ol className="grid gap-3">
            {guide.map(([title, body, go], i) => (
              <li key={title} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
                <span aria-hidden className="grid size-7 place-items-center rounded-full border border-stroke-strong text-small font-semibold text-ink tabular-nums">
                  {i + 1}
                </span>
                <span className="grid min-w-0 gap-0.5">
                  <span className="text-body font-medium text-ink">{title}</span>
                  <span className="text-small text-pretty text-ink-2">{body}</span>
                  {go && (
                    <button type="button" onClick={go} className="mt-1 inline-flex w-fit items-center gap-1 rounded-control text-small font-medium text-ink underline underline-offset-4">
                      {t("home.guide1Cta")}
                      <ArrowRight aria-hidden className="size-3.5" />
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ol>
          <div className="grid gap-2 border-t border-stroke pt-3">
            <p className="text-small text-pretty text-ink-2">{t("home.notLinkedBody")}</p>
            <Button variant="secondary" size="lg" onClick={onBot}>
              {t("home.notLinkedCta")}
            </Button>
          </div>
        </section>
      ) : (
        <>
          {showPasses && (
            <ListGroup id="tg-passes" label={listLabel(t("home.passes"), passes?.length)} footer={passes && passes.length > 0 ? t("home.expiredNote") : undefined} pageSize={PAGE} pageLabel={pageLabel}>
              {passes === null ? (
                <SkeletonRows n={2} />
              ) : passes.length === 0 ? (
                <EmptyLine>{t("home.passesEmpty")}</EmptyLine>
              ) : (
                passes.map((p) => (
                  <ListRow
                    key={p.number}
                    onClick={() => onPass(p.number)}
                    leading={
                      <RowMark>
                        <KeyRound strokeWidth={1.75} />
                      </RowMark>
                    }
                    title={
                      <>
                        {t("home.passTitle", { number: p.number })}
                        <span className="font-normal text-ink-2"> · {p.planTitle}</span>
                      </>
                    }
                    // The date never truncates ("until 19 Jan 20…"): on a narrow row it wraps under the chip.
                    subtitle={
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <StatusChip kind="pass" status={p.status} className="h-6 px-2" />
                        {passSub(p) && <span className="whitespace-nowrap">{passSub(p)}</span>}
                      </span>
                    }
                  />
                ))
              )}
            </ListGroup>
          )}

          <ListGroup id="tg-deals" label={listLabel(t("home.deals"), sortedDeals?.length)} pageSize={PAGE} pageLabel={pageLabel}>
            {sortedDeals === null ? (
              <SkeletonRows n={2} />
            ) : sortedDeals.length === 0 ? (
              <EmptyLine>{t("home.dealsEmpty")}</EmptyLine>
            ) : (
              sortedDeals.map((d) => (
                <ListRow
                  key={d.id}
                  onClick={() => onDeal(d.id)}
                  leading={
                    <span className="relative">
                      <RowMark className={cn(d.needsYou && "border-ink/40")}>
                        <ShieldCheck strokeWidth={1.75} />
                      </RowMark>
                      {d.needsYou && (
                        <span aria-hidden className="absolute -top-0.5 -right-0.5 size-3 rounded-full border-2 border-surface-1 bg-ink" />
                      )}
                    </span>
                  }
                  // The whole name, on as many lines as it needs (a deal's text is 200 characters at most): the row must say
                  // what the deal is about without opening it. `wrap-anywhere`: a long @username breaks instead of being cut.
                  title={<span className="block whitespace-normal wrap-anywhere">{d.what.charAt(0).toUpperCase() + d.what.slice(1)}</span>}
                  // The amount and "Kepil #id" sit under the name, not beside it, so the name has the row's full width.
                  // Both lines wrap on a narrow row: the chip, the role, "Needs you" and the amount are never clipped.
                  subtitle={
                    <span className="grid min-w-0 flex-1 gap-1">
                      <span className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <StatusChip kind="deal" status={d.status} role={d.role} className={ROW_CHIP} />
                        <Money zec={d.price.zec} size="sm" className="text-ink" />
                      </span>
                      <span className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2">
                        <span>
                          {t(d.role === "seller" ? "deal.sell" : "deal.buy")}
                          {d.needsYou && (
                            <>
                              {" · "}
                              <span className="font-medium text-ink">{t("home.needsYou")}</span>
                            </>
                          )}
                        </span>
                        <span className="tabular-nums">{t("home.dealTitle", { id: d.id })}</span>
                      </span>
                    </span>
                  }
                />
              ))
            )}
          </ListGroup>
        </>
      )}

      {/* The empty account has the same walkthrough as step 1 of its guide above. */}
      {!notLinked && onWallet && (
        <LinkCard onClick={onWallet} icon={<Wallet strokeWidth={1.75} />} title={t("home.startTitle")} body={t("home.startBody")} />
      )}

      <LinkCard
        onClick={onEsep}
        icon={<FileSpreadsheet strokeWidth={1.75} />}
        title={t("home.esepTitle")}
        body={
          <>
            {t("home.esepBody", { price: formatZec(ESEP_PRICE_ZEC, { unit }) })}
            <span className="mt-1.5 flex items-center gap-1 font-medium text-ink">
              {t("home.esepCta")}
              <ArrowUpRight aria-hidden className="size-3.5" />
            </span>
          </>
        }
        trailing={<span aria-hidden />}
      />
    </div>
  );
}
