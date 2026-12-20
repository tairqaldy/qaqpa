"use client";

// The branded 404, one per link type (flow spec §7.3, P5, R25; job S1). What happened, the likely cause, the way
// on, and three pages to read. `kind`:
//   page  app/not-found.tsx: any unknown URL. Link cards, then the lost-link line and "Open the bot" / "Home".
//   pass  app/(public)/p/[token]/not-found.tsx: "Open the bot" (primary), "Home".
//   deal  app/(public)/d/[token]/not-found.tsx: "Open the bot" (primary), "See a finished sample deal" (/d/sample,
//         live deal №1 as a labelled sample, for a reader without Telegram), "Home".
//   plan  app/(public)/join/[slug]/not-found.tsx: "Try the practice pass" (/join/practice), "Home"; on
//         /join/practice itself only "Home", so the page never links to itself.
// A broken token link's buttons come straight under its words, before the link cards, so the one thing to do is
// above the fold on a 390 × 844 phone. The coin is the flip scene (the page's one canvas): it tosses into heads
// once on load and a tap tosses it again; under reduced motion (the OS, or ?rm=1 through MotionConfig) it is
// the still image, and a tap crossfades heads and tails. Rendered inside PublicShell by every caller, so the
// header, the testnet banner and the footer are always there: the wide shell for `page` (app/not-found.tsx), the
// pay shell for a broken pass, deal or plan link, so the header doesn't change between the route's loading
// skeleton and its 404. In the 560 px pay column the link cards stack in one column of rows.
// The coin's keyboard focus ring outlines the space the toss flies through, so it never sits empty while the
// coin is in the air.

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, ArrowUpRight, BookOpen, KeyRound, ShieldCheck } from "lucide-react";
import { useReducedMotionConfig } from "motion/react";
import { CoinStage } from "@/components/coin/coin-stage";
import { NAV_BACK, NAV_FORWARD } from "@/components/flow/page-transition";
import { Button } from "@/components/ui/button";
import { defineDict, useT } from "@/lib/i18n";
import { notFoundCopy } from "@/lib/i18n/flow/not-found";
import { cn } from "@/lib/utils";
import { BOT_URL } from "./links";

export type NotFoundKind = "page" | "pass" | "deal" | "plan";

/** The plan 404's body on /join/practice itself, where "try the practice pass" would point back to this page. */
const practiceOff = defineDict({
  en: { body: "This server isn't selling the practice pass right now. Ask the channel for its join link." },
  ru: { body: "Этот сервер сейчас не продаёт учебный пропуск. Попросите у канала ссылку для вступления." },
  // KK: proofread
  kk: { body: "Бұл сервер қазір сынақ рұқсатнамасын сатпайды. Арнадан кіру сілтемесін сұраңыз." },
});

const LINKS = [
  { key: "how", href: "/how-it-works", icon: BookOpen },
  { key: "privacy", href: "/privacy", icon: ShieldCheck },
  { key: "creators", href: "/creators", icon: KeyRound },
] as const;

export function NotFoundView({ kind = "page" }: { kind?: NotFoundKind }) {
  const t = useT(notFoundCopy);
  const tp = useT(practiceOff);
  const token = kind !== "page";
  // On /join/practice itself (the practice plan is off sale on this server), "Try the practice pass" would lead
  // back to this same page, so the page never links to itself: Home stands alone there.
  const pathname = usePathname();
  const practiceHere = kind === "plan" && /^\/join\/practice\/?$/.test(pathname ?? "");

  const buttons = (
    <div className={token ? "grid w-full max-w-pay gap-2 sm:flex sm:flex-wrap sm:justify-center" : "flex flex-wrap justify-center gap-2"}>
      {kind === "plan" ? (
        practiceHere ? null : (
          <Button asChild size={token ? "lg" : "default"}>
            <Link href="/join/practice" transitionTypes={NAV_FORWARD}>
              {t("actions.practice")}
              <ArrowRight aria-hidden />
            </Link>
          </Button>
        )
      ) : (
        <Button asChild variant={token ? "primary" : "secondary"} size={token ? "lg" : "default"}>
          <a href={BOT_URL} target="_blank" rel="noopener noreferrer">
            {t("actions.openBot")}
            <ArrowUpRight aria-hidden />
            <span className="sr-only"> ({t("actions.newTab")})</span>
          </a>
        </Button>
      )}
      {kind === "deal" && (
        // A reader without Telegram (a judge) still gets to a deal page: live deal №1 as a labelled sample.
        <Button asChild variant="secondary" size="lg">
          <Link href="/d/sample" transitionTypes={NAV_FORWARD}>
            {t("actions.sampleDeal")}
            <ArrowRight aria-hidden />
          </Link>
        </Button>
      )}
      <Button asChild variant={practiceHere ? "secondary" : "ghost"} size={token ? "lg" : "default"}>
        <Link href="/" transitionTypes={NAV_BACK}>
          {t("actions.home")}
        </Link>
      </Button>
    </div>
  );

  return (
    <div
      className={cn(
        "mx-auto grid w-full justify-items-center gap-10",
        // top: the toss rises 115 px above the coin box, so it (and the focus ring) clear the sticky header;
        // the pay shell's main adds 20 px
        token ? "max-w-pay pt-25 pb-10 sm:pb-16" : "max-w-landing px-4 pt-30 pb-16 sm:px-6 sm:pb-24",
      )}
    >
      <div className="grid w-full max-w-pay justify-items-center gap-5 text-center animate-enter [[data-rm]_&]:animate-none">
        <FlipCoin label={t("toss")} />
        <p className="text-label">{t(`kinds.${kind}.label`)}</p>
        <h1 className="text-display-2 text-balance">{t(`kinds.${kind}.title`)}</h1>
        <p className="text-lead text-pretty">{practiceHere ? tp("body") : t(`kinds.${kind}.body`)}</p>
      </div>
      {token && buttons}
      <nav aria-labelledby="nf-links" className="grid w-full max-w-[56rem] gap-3">
        <h2 id="nf-links" className="sr-only">
          {t("links.title")}
        </h2>
        <ul className={cn("grid gap-2", !token && "sm:grid-cols-3 sm:gap-3")}>
          {LINKS.map(({ key, href, icon: Icon }) => (
            <li key={key}>
              <Link
                href={href}
                transitionTypes={NAV_FORWARD}
                className={cn(
                  "group surface flex h-full items-center gap-4 p-4 transition-[border-color,background-color] duration-(--dur-ui) ease-q hover:border-stroke-strong hover:bg-surface-2",
                  !token && "sm:grid sm:content-start sm:gap-3 sm:p-5",
                )}
              >
                <span className={cn("flex shrink-0 items-center justify-between", !token && "sm:w-full")}>
                  <span className="grid size-10 place-items-center rounded-control border border-stroke-strong">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  {!token && (
                    <ArrowRight
                      className="hidden size-4 text-ink-3 transition-transform duration-(--dur-ui) ease-q group-hover:translate-x-0.5 group-hover:text-ink sm:block"
                      aria-hidden
                    />
                  )}
                </span>
                <span className={cn("grid min-w-0 flex-1 gap-0.5", !token && "sm:gap-1")}>
                  <span className="text-h3">{t(`links.${key}.title`)}</span>
                  <span className="text-small">{t(`links.${key}.body`)}</span>
                </span>
                <ArrowRight className={cn("size-4 shrink-0 text-ink-3", !token && "sm:hidden")} aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {!token && (
        <div className="grid max-w-pay justify-items-center gap-4 text-center">
          <p className="text-body text-pretty text-ink-2">{t("lost")}</p>
          {buttons}
        </div>
      )}
    </div>
  );
}

/** For useSyncExternalStore: nothing to watch, only "has this client hydrated". */
const subscribeNothing = () => () => {};

/**
 * The 404's coin: CoinStage "flip" in a portrait box, so the toss has headroom. The box is 213 × 284 (3:4, the
 * portrait framing below 0.85:1) and the coin sits in it at x 157–596, y 421–930 of 780 × 1040 (measured on
 * public/coin/stage/flip-heads-p.webp), so it is laid out around the 120 × 139 coin: the toss rises into the
 * space above, and the button that tosses it covers only the coin. Its focus ring is drawn on the scene box
 * (the ring after the button, `peer-focus-visible`) from its top down to the coin's resting edge: the whole path
of the toss, clear of the label under the coin.
 */
function FlipCoin({ label }: { label: string }) {
  const [side, setSide] = useState<"heads" | "tails">("heads");
  // motion's useReducedMotionConfig() is null on the server but already true on the first client render when the OS
  // asks for reduced motion, and CoinStage then drops the <canvas> the server drew: a hydration error on every 404.
  // So the override reaches CoinStage only after hydration (`hydrated` is false on the server and while hydrating);
  // until then CoinStage's own hydration-safe prefers-reduced-motion hook decides, and the still swaps in right after.
  const rm = useReducedMotionConfig();
  const hydrated = useSyncExternalStore(subscribeNothing, () => true, () => false);
  const reduced = hydrated ? (rm ?? undefined) : undefined;
  return (
    <div className="relative h-[139px] w-[120px]">
      <CoinStage
        scene="flip"
        state={side}
        reducedMotion={reduced}
        className="pointer-events-none absolute top-[-115px] left-[-43px] h-[284px] w-[213px]"
      />
      <button
        type="button"
        aria-label={label}
        onClick={() => setSide((s) => (s === "heads" ? "tails" : "heads"))}
        className="peer absolute inset-0 cursor-pointer rounded-full focus-visible:outline-none"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute top-[-115px] bottom-0 left-[-43px] w-[213px] rounded-hero outline-offset-2 peer-focus-visible:outline-2 peer-focus-visible:outline-(--focus) peer-focus-visible:outline-solid"
      />
    </div>
  );
}
