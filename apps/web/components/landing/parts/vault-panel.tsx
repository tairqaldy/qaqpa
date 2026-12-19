"use client";

import { useEffect, useRef, useState } from "react";
import { SceneSlot, hasWebGL2, useNearViewport } from "@/components/landing/parts/scene-slot";
import { stageStill } from "@/components/coin/coin-stage";
import { usePrefersReducedMotion } from "@/components/coin/use-coin-env";
import { GlassCard } from "@/components/primitives/glass-card";
import { Money } from "@/components/primitives/money";
import { useT } from "@/lib/i18n";
import { vault } from "@/lib/i18n/landing/vault";
import { cn } from "@/lib/utils";

/** Where the deal's money is (.loop/web/landing-spec.md §7.1): the vault scene's four states. */
export type VaultState = "buyer" | "held" | "released" | "refunded";
export const VAULT_STATES: readonly VaultState[] = ["buyer", "held", "released", "refunded"];

/** The section's sample deal (§1.9, under the Kepil section's SampleTag): Kepil's fee is 1% of the price. */
const DEAL = { price: "0.5", fee: "0.005", sellerGets: "0.495" } as const;

/** The stage: 16:10, as the scene's camera and its stills frame it. */
const STAGE = "absolute inset-x-0 top-0 aspect-[16/10] w-full";
/**
 * The box shown: the stage with its bottom 12% cut off. The camera keeps the coin's whole hop in frame, so the
 * band above the vault is the hop's room and stays; below the rail (the floor) is a fifth of the frame that nothing
 * ever enters, and cutting most of it brings the numbers up under the scene (27 px at 390, 50 at 1440).
 */
const BOX = "relative aspect-[16/8.8] w-full overflow-hidden";

/** Each figure sits under its place in the scene: the price under the buyer, the fee under the vault, the payout under the seller. */
const ALIGN = {
  start: "items-start text-left",
  center: "items-center text-center",
  end: "items-end text-right",
} as const;

/**
 * The Kepil vault and the deal's numbers (§7.1, §7.4): the gold ZEC coin (held money is confirmed money) goes
 * from the buyer into the glass vault, turns slowly there while Kepil holds it, then leaves for the seller or goes
 * back to the buyer. 16 below, one solid card with the price, Kepil's 1% fee and what the seller gets, all white,
 * each under its place in the scene (buyer left, vault centre, seller right).
 *
 * The scene is a SceneSlot in a 16:10 box, fluid: 662 × 414 in the section's columns 6–12 of the landing's 1152
 * content box at 1440, 358 × 224 at 390, shown in a box that cuts off its empty bottom (BOX). It is live only near the viewport, so the page never runs more than the
 * hero coin and this one. `intro` is off, so a stage that mounts late (scrolled back near) opens on the settled
 * pose of the current state; each later change of `state` plays the move. The label (`scene.*`) is the scene's
 * accessible name.
 *
 * When the stage can never go live (reduced motion, §7.6, or no WebGL2: Tor at Safest, Lockdown Mode, blocklisted
 * GPUs) there is no canvas. SceneSlot alone would swap its still at once, so the panel stacks the four stills
 * (each a SceneSlot, which can only be a plain lazy image here and picks the -light set on a light page) and
 * crossfades them in 180 ms. They blend with plus-lighter inside an isolated box, so the vault, which is in every
 * still, stays at full strength through the fade and only the coin crossfades.
 */
export function VaultPanel({ state, className }: { state: VaultState; className?: string }) {
  const t = useT(vault);
  const reduced = usePrefersReducedMotion();
  const label = t(`scene.${state}`);

  // WebGL2, probed the way SceneSlot does it (once per page, shared cache), when the panel first comes near.
  const boxRef = useRef<HTMLDivElement>(null);
  const { near } = useNearViewport(boxRef);
  const [gl2, setGl2] = useState<boolean | null>(null);
  useEffect(() => {
    if (!near || reduced || gl2 !== null) return;
    const id = requestAnimationFrame(() => setGl2(hasWebGL2()));
    return () => cancelAnimationFrame(id);
  }, [near, reduced, gl2]);
  const stills = reduced || gl2 === false;

  return (
    <div ref={boxRef} className={cn("grid gap-4", className)} data-vault-state={state}>
      {stills ? (
        <div role="img" aria-label={label} className={BOX}>
          <div className={cn(STAGE, "isolate")}>
            {VAULT_STATES.map((s) => (
              <SceneSlot
                key={s}
                scene="vault"
                mark="zec"
                state={s}
                intro={false}
                still={stageStill("vault", s)}
                className={cn(
                  "absolute inset-0 mix-blend-plus-lighter transition-opacity duration-(--dur-ui) ease-q",
                  s === state ? "opacity-100" : "opacity-0",
                )}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className={BOX}>
          <SceneSlot
            scene="vault"
            mark="zec"
            state={state}
            intro={false}
            still={stageStill("vault", state)}
            label={label}
            className={STAGE}
          />
        </div>
      )}

      <GlassCard variant="solid" spotlight={false} role="group" aria-label={t("numbers")} className="p-4">
        <dl className="grid grid-cols-3 gap-3">
          <Figure term={t("price")} zec={DEAL.price} align="start" />
          <Figure term={t("fee")} zec={DEAL.fee} align="center" />
          <Figure term={t("sellerGets")} zec={DEAL.sellerGets} align="end" />
        </dl>
      </GlassCard>
    </div>
  );
}

/**
 * One column of the numbers row: the label, then the amount. A label that wraps (RU, KK at 390) pushes nothing:
 * the columns share the row's height and every amount sits on the bottom line.
 */
function Figure({ term, zec, align }: { term: string; zec: string; align: keyof typeof ALIGN }) {
  return (
    <div className={cn("flex min-w-0 flex-col justify-between gap-1", ALIGN[align])}>
      <dt className="text-label">{term}</dt>
      <dd className="text-ink">
        <Money zec={zec} size="md" />
      </dd>
    </div>
  );
}
