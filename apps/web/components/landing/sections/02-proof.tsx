"use client";

// Section 02: the proof strip (.loop/web/landing-spec.md §3). Evidence, not a moment: two real testnet
// transactions on a public explorer, the log of Esep order no. 1, and the block the server is watching right now.
// One solid card. At 1024 and up the four items sit in a row split by 1 px rules; below, a 2 × 2 grid
// (centred at 680 between 768 and 1023) where each cell is the link's hit target, at least 44 tall.
// Links sit at the bottom of their cell, so they line up when a fact wraps. A note under the items says
// what the explorer shows (no amount or address; its 0.0001 TAZ line is the fee), so a judge who opens a
// link before section 04 does not read the fee as the payment. A second line gives README §3's pool check (all seven
// live transactions: version 6, Ironwood, no transparent parts, two explorers) and links docs/verify.md.
// No gold: these are facts, not the visitor's money. The facts come from lib/proof.ts (README §6).
//
// The live block: the first value is the server-rendered health (useNetwork), so the number is in the
// first HTML. GET /api/health runs at once and then every 30 s, only while the strip is in the viewport
// and the tab is visible. The first answer replaces the server value without a roll (that value can be
// minutes old); every later new block rolls only the digits that changed (DigitRoll, 180 ms, instant
// with reduced motion). Item 4 is left out in demo mode, when zecd is not ok, without a height, or after two
// failed polls in a row (a dead API must not leave a stale "Watching block" on screen).

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useInView } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { DigitRoll } from "@/components/landing/parts/digit-roll";
import { GlassCard } from "@/components/primitives/glass-card";
import { Money } from "@/components/primitives/money";
import { useNetwork } from "@/components/primitives/network";
import { Section } from "@/components/primitives/section";
import { LiveDot } from "@/components/primitives/status-chip";
import { api } from "@/lib/api";
import type { PublicHealthDTO } from "@/lib/dto";
import { explorerTxUrl } from "@/lib/explorer";
import { groupDigits } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { proof } from "@/lib/i18n/landing/proof";
import { shared } from "@/lib/i18n/landing/shared";
import { PROOF, shortTxid } from "@/lib/proof";
import { cn } from "@/lib/utils";

/** Spec §1.7: the strip polls /api/health every 30 s while it is in view and the tab is visible. */
const POLL_MS = 30_000;
/** After this many failed polls in a row the block is treated as unknown and item 4 leaves. */
const MAX_FAILURES = 2;
/**
 * The network fee of both proof transactions. README §3: each is "a version 6 transaction with an Ironwood
 * bundle of 2 actions, no transparent inputs or outputs and a 10,000 zat fee". Not in README §6, so it is
 * kept here and not in lib/proof.ts.
 */
const FEE_ZEC = "0.0001";

function subscribeVisibility(cb: () => void) {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
}
/** True while the tab is visible; true on the server. */
const useTabVisible = () =>
  useSyncExternalStore(subscribeVisibility, () => document.visibilityState === "visible", () => true);

/** The block height worth showing, or null: never in demo mode, never when zecd is down or has no height. */
function liveHeight(h: PublicHealthDTO | null): number | null {
  if (!h || h.demo || !h.zecd.ok || h.zecd.height == null) return null;
  return h.zecd.height;
}

/** "Kepil no. {id} paid out {amount}" with a React node where `{key}` stands (any position, KK puts it first). */
function fill(template: string, key: string, node: React.ReactNode): React.ReactNode {
  const at = template.indexOf(`{${key}}`);
  if (at < 0) return template;
  return (
    <>
      {template.slice(0, at)}
      {node}
      {template.slice(at + key.length + 2)}
    </>
  );
}

/**
 * The health this strip shows, with `polled` false until the first answer from the browser. Polls only in
 * view (motion useInView, not once) and while the tab is visible; scrolling back in waits out the rest of
 * the 30 s since the last request, so scrolling up and down never adds requests.
 */
function useLiveHealth(ref: React.RefObject<HTMLElement | null>) {
  const net = useNetwork();
  const [polled, setPolled] = useState<PublicHealthDTO | null>(null);
  const [failures, setFailures] = useState(0);
  const inView = useInView(ref);
  const visible = useTabVisible();
  const last = useRef(0);
  const demo = (polled ?? net.health)?.demo ?? net.demo;

  useEffect(() => {
    if (!inView || !visible || demo) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      last.current = Date.now();
      api
        .getHealth()
        .then((h) => {
          setPolled(h);
          setFailures(0);
        })
        .catch(() => {
          // Keep the last value for one miss; the next tick asks again.
          setFailures((f) => f + 1);
        })
        .finally(() => {
          if (!stopped) timer = setTimeout(tick, POLL_MS);
        });
    };
    timer = setTimeout(tick, Math.max(0, last.current + POLL_MS - Date.now()));
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [inView, visible, demo]);

  return { health: polled ?? net.health, polled: polled !== null, down: failures >= MAX_FAILURES };
}

/**
 * An external link: the cell is its hit target below 1024 (a stretched ::after over the `relative` cell, 44
 * or more tall), the text alone above. The link's own box is one line, so its focus ring keeps clear of the
 * fact above it.
 */
function ProofLink({ href, label, aria }: { href: string; label: string; aria: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={aria}
      className={cn(
        "inline-flex w-fit items-center gap-1 rounded-chip text-small text-ink-2 underline decoration-stroke-strong underline-offset-4 transition-colors duration-150 hover:text-ink hover:decoration-ink",
        "after:absolute after:inset-0 after:content-[''] lg:after:hidden",
      )}
    >
      {label}
      <ArrowUpRight aria-hidden className="size-3.5 shrink-0" />
    </a>
  );
}

/**
 * Cell borders and padding by position. Below 1024: a 2 × 2 grid, 12 px from each inner rule, the outer
 * edges on the card's own padding. At 1024 and up: one row, a rule between items with 24 px on each side.
 */
const CELL = [
  "pr-3 pb-3 border-r border-b",
  "pl-3 pb-3 border-b lg:border-l",
  "pr-3 pt-3 border-r lg:border-l",
  "pl-3 pt-3 lg:border-l",
] as const;

export function Proof() {
  const t = useT(proof);
  const s = useT(shared);
  const ref = useRef<HTMLUListElement>(null);
  const { health, polled, down } = useLiveHealth(ref);
  const height = down ? null : liveHeight(health);
  // "0.64" in English, "0,64" in Russian and Kazakh. Not Intl: browsers without kk data would print "0.64" and
  // disagree with the server's HTML.
  const cost = PROOF.esepOrder.costCents.toFixed(2).replace(".", t.lang === "en" ? "." : ",");
  const newTab = s("newTab");

  const passHref = explorerTxUrl(PROOF.pass.txid, "testnet");
  const kepilHref = explorerTxUrl(PROOF.kepil.txid, "testnet");

  const items: { key: string; fact: React.ReactNode; link?: React.ReactNode }[] = [
    {
      key: "pass",
      fact: t("pass", { number: PROOF.pass.number, sec: PROOF.pass.activeAfterSec }),
      link: passHref && <ProofLink href={passHref} label={t("passLink")} aria={t("txAria", { short: shortTxid(PROOF.pass.txid), newTab })} />,
    },
    {
      key: "kepil",
      fact: fill(t("kepil", { id: PROOF.kepil.id }), "amount", <Money zec={PROOF.kepil.payoutZec} unit="TAZ" size="inherit" />),
      link: kepilHref && <ProofLink href={kepilHref} label={t("kepilLink")} aria={t("payoutAria", { short: shortTxid(PROOF.kepil.txid), newTab })} />,
    },
    {
      key: "esep",
      fact: t("esep", { order: PROOF.esepOrder.number, cost }),
      link: <ProofLink href={PROOF.esepOrder.log} label={t("esepLink")} aria={t("logAria", { newTab })} />,
    },
  ];
  if (height !== null) {
    items.push({
      key: "block",
      fact: (
        <span className="inline-flex items-start gap-2">
          {/* One line box tall, so the dot sits on the first line when the number wraps at 390. */}
          <span className="flex h-[1lh] items-center">
            {/* Static under reduced motion (spec §3.5): globals.css only cuts the pulses to one. */}
            <LiveDot className="motion-reduce:animate-none" />
          </span>
          <span>
            {/* Remounted once, when the browser's first answer replaces the server's value: no roll for that. */}
            {fill(t("block"), "n", <DigitRoll key={polled ? "live" : "ssr"} text={groupDigits(String(height))} />)}
          </span>
        </span>
      ),
    });
  }

  return (
    <Section id="proof" labelledBy="proof-label" className="pt-0">
      <GlassCard
        variant="solid"
        spotlight={false}
        className="mx-auto grid w-full max-w-[680px] gap-3 p-4 lg:max-w-none lg:p-6"
      >
        <h2 id="proof-label" className="text-label">
          {t("label")}
        </h2>
        <ul ref={ref} className={cn("grid grid-cols-2 tabular-nums", height !== null ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
          {items.map((it, i) => (
            <li
              key={it.key}
              className={cn(
                // content-between: the link pins to the bottom of the stretched cell; a lone fact stays on top.
                "relative grid min-h-11 min-w-0 content-between gap-2 border-stroke lg:gap-1",
                CELL[i],
                // Item 3 keeps its right rule only when item 4 is there to be split from.
                i === 2 && height === null && "border-r-0",
                "lg:border-r-0 lg:border-b-0 lg:px-6 lg:py-0",
                i === 0 && "lg:border-l-0 lg:pl-0",
                i === items.length - 1 && "lg:pr-0",
              )}
            >
              <p className="text-small text-balance text-ink">{it.fact}</p>
              {it.link}
            </li>
          ))}
        </ul>
        {(passHref || kepilHref) && (
          <p className="text-label text-pretty">{fill(t("note"), "fee", <Money zec={FEE_ZEC} unit="TAZ" size="inherit" />)}</p>
        )}
        {/* README §3: what the two explorers show for every live transaction, and where a judge re-checks it. */}
        <p className="text-label text-pretty tabular-nums">
          {t("pool", { count: PROOF.ironwood.count })}{" "}
          <a
            href={PROOF.ironwood.verify}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("poolAria", { newTab })}
            className="rounded-chip whitespace-nowrap text-ink-2 underline decoration-stroke-strong underline-offset-4 transition-colors duration-150 hover:text-ink hover:decoration-ink"
          >
            {t("poolLink")}
            <ArrowUpRight aria-hidden className="ml-0.5 inline-block size-3 align-[-0.1em]" />
          </a>
        </p>
      </GlassCard>
    </Section>
  );
}
