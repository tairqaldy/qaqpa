"use client";

import { useId, useSyncExternalStore } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Eye, EyeOff } from "lucide-react";
import { GlassCard } from "@/components/primitives/glass-card";
import { useCoinUnit } from "@/components/primitives/network";
import { useT } from "@/lib/i18n";
import { labels } from "@/lib/i18n/landing/labels";
import { cn } from "@/lib/utils";

/*
 * Privacy labels for the landing's X-ray (section 05, landing-spec §6): one card per viewer, two for a
 * Kepil deal, and the chip both use (Esep, section 07, reuses PrivacyChip). Apple App Privacy labels (R24).
 *   <ViewerLabel viewer="telegram" />      the card beside the receipt; its content crossfades on a switch
 *   <KepilLabels />                         "In a Kepil deal" + the operator and other-side cards
 *   <PrivacyChip kind="never">Memos</PrivacyChip>
 * Copy and the truth notes: lib/i18n/landing/labels.ts. A "never" that holds only when the payer pays from a
 * shielded balance is listed under that condition, never as a flat promise.
 */

export type Viewer = "you" | "chain" | "telegram" | "creator" | "ai";
/** The five viewers in the X-ray's order. */
export const VIEWERS: readonly Viewer[] = ["you", "chain", "telegram", "creator", "ai"] as const;

type CardKey = Viewer | "op" | "side";

const EASE = [0.2, 0.8, 0.2, 1] as const;

const noop = () => () => {};
/** False on the server and while hydrating, true after: so a value read from the client's settings matches the
 *  server HTML on the first render and changes only after hydration. */
function useMounted() {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}

/**
 * Sees: Eye 14, 1 px solid stroke-strong outline and a 4 % ink fill. Never sees: EyeOff 14, 1 px dashed
 * border, no fill. Radius 8, padding 6/10, text-small. The icon is decorative, so a chip says sees or never
 * only through the list it sits in: label that list, or pass `srKind` to a chip that stands alone
 * (it prepends a screen-reader-only "Sees:" / "Never sees:").
 */
export function PrivacyChip({
  kind,
  children,
  as: Tag = "span",
  srKind = false,
  className,
}: {
  kind: "sees" | "never";
  children: React.ReactNode;
  as?: "span" | "li";
  srKind?: boolean;
  className?: string;
}) {
  const t = useT(labels);
  const Icon = kind === "sees" ? Eye : EyeOff;
  return (
    <Tag
      data-slot="privacy-chip"
      data-kind={kind}
      className={cn(
        "inline-flex max-w-full items-start gap-1.5 rounded-chip border border-stroke-strong px-2.5 py-1.5 text-small",
        kind === "sees" ? "border-solid bg-ink/[0.04] text-ink" : "border-dashed text-ink-2",
        className,
      )}
    >
      <Icon aria-hidden className={cn("mt-0.5 size-3.5 shrink-0", kind === "sees" && "text-ink-2")} strokeWidth={1.75} />
      {/* Greedy wrap: text-small's `pretty` pulls a word down and leaves the chip's first line half empty. */}
      <span className="min-w-0 [text-wrap:wrap]">
        {srKind && <span className="sr-only">{t(kind)}: </span>}
        {children}
      </span>
    </Tag>
  );
}

function ChipList({ kind, items, labelledBy }: { kind: "sees" | "never"; items: string[]; labelledBy: string }) {
  // role="list": Safari drops list semantics from a <ul> with list-style none.
  return (
    <ul role="list" aria-labelledby={labelledBy} className="flex flex-wrap gap-2">
      {items.map((s) => (
        <PrivacyChip key={s} kind={kind} as="li">
          {s}
        </PrivacyChip>
      ))}
    </ul>
  );
}

/** Keys of a list in English (the complete dictionary), in order; [] when the card has no such list. */
function keysOf(card: CardKey, list: "sees" | "never" | "shielded"): string[] {
  const v = (labels.en[card] as Record<string, unknown>)[list];
  return v && typeof v === "object" ? Object.keys(v) : [];
}

/** A model id such as "openai/gpt-5-mini" never breaks at its hyphens. */
function keepIdsWhole(text: string): React.ReactNode {
  return text.split(/([\w.-]+\/[\w.-]+)/).map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/**
 * Role, Sees, Never sees (plain, then under the shielded-balance condition) and the note, 16 px apart.
 * The visible list labels are aria-hidden: each list is named by them through aria-labelledby, so a screen
 * reader hears "Telegram, Sees, list" once instead of the label and then the list name.
 */
function LabelBody({ card, title, titleAs: H, titleVisible }: { card: CardKey; title: string; titleAs: "h3" | "h4"; titleVisible: boolean }) {
  const t = useT(labels);
  const unit = useCoinUnit();
  const id = useId();
  const tr = (key: string) => t(`${card}.${key}` as never, { unit });
  const list = (name: "sees" | "never" | "shielded") => keysOf(card, name).map((k) => tr(`${name}.${k}`));
  const sees = list("sees");
  const never = list("never");
  const shielded = list("shielded");
  const hasNote = typeof (labels.en[card] as Record<string, unknown>).note === "string";

  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <H id={`${id}-title`} className={titleVisible ? "text-h3" : "sr-only"}>
          {title}
        </H>
        <p className="text-body text-ink-2">{keepIdsWhole(tr("role"))}</p>
      </div>

      <div className="grid gap-2">
        <p id={`${id}-sees`} aria-hidden className="text-label">
          {t("sees")}
        </p>
        <ChipList kind="sees" items={sees} labelledBy={`${id}-title ${id}-sees`} />
      </div>

      {(never.length > 0 || shielded.length > 0) && (
        <div className="grid gap-2">
          {/* With no unconditional list, the condition joins the label: "Never sees if you pay from a shielded balance". */}
          <p id={`${id}-never`} aria-hidden className="text-label">
            {never.length > 0 ? t("never") : t("neverIfShielded")}
          </p>
          {never.length > 0 && <ChipList kind="never" items={never} labelledBy={`${id}-title ${id}-never`} />}
          {shielded.length > 0 &&
            (never.length > 0 ? (
              <>
                <p id={`${id}-if`} aria-hidden className="mt-1 text-label">
                  {t("ifShieldedAlso")}
                </p>
                <ChipList kind="never" items={shielded} labelledBy={`${id}-title ${id}-never ${id}-if`} />
              </>
            ) : (
              <ChipList kind="never" items={shielded} labelledBy={`${id}-title ${id}-never`} />
            ))}
        </div>
      )}

      {hasNote && <p className="text-small text-ink-3">{tr("note")}</p>}
    </div>
  );
}

/**
 * The label card for one viewer of a pass payment (spec §6.3, §6.4). A solid card, padding 16 / 24.
 * All five bodies sit stacked in one grid cell, so the card always has the tallest body's height and a
 * viewer switch never moves what sits below it (nothing animates height, spec §6.5). A switch crossfades in
 * place: the new body fades in with a 4 px rise, 180 ms; the old one fades out in 120 ms and then drops back
 * to its start offset while invisible. The first render does not animate. Reduced motion: opacity only, the
 * bodies never move (useReducedMotion drops the offset, after hydration: useReducedMotion reads null on the server
 * and the setting on the client, so the server's offset is kept for the first render or hydration would not match).
 * Hidden bodies are inert and aria-hidden.
 * `heading` shows the viewer's name as a visible h3; without it the name is an sr-only h3, because in
 * the X-ray the toggle beside the receipt already shows it.
 */
export function ViewerLabel({ viewer, heading = false, className }: { viewer: Viewer; heading?: boolean; className?: string }) {
  const t = useT(labels);
  const reduce = useReducedMotion();
  const mounted = useMounted();
  const rise = mounted && reduce ? 0 : 4;
  return (
    <GlassCard variant="solid" spotlight={false} data-slot="viewer-label" data-viewer={viewer} className={cn("grid p-4 md:p-6", className)}>
      {VIEWERS.map((v) => {
        const on = v === viewer;
        return (
          <motion.div
            key={v}
            data-active={on || undefined}
            aria-hidden={!on || undefined}
            inert={!on}
            className="col-start-1 row-start-1"
            style={{ pointerEvents: on ? "auto" : "none" }}
            initial={false}
            animate={
              on
                ? { opacity: 1, y: 0, transition: { duration: 0.18, ease: EASE } }
                : { opacity: 0, y: rise, transition: { opacity: { duration: 0.12, ease: EASE }, y: { duration: 0, delay: 0.12 } } }
            }
          >
            <LabelBody card={v} title={t(`name.${v}`)} titleAs="h3" titleVisible={heading} />
          </motion.div>
        );
      })}
    </GlassCard>
  );
}

/**
 * "In a Kepil deal" (h3, text-h3) and, 16 below, the Kepil operator and the other side: two solid cards,
 * side by side from 1024 px, stacked below. Pass `heading={false}` when the section renders its own title.
 */
export function KepilLabels({ heading = true, className }: { heading?: boolean; className?: string }) {
  const t = useT(labels);
  const id = useId();
  const level = heading ? "h4" : "h3";
  return (
    <div role={heading ? "group" : undefined} aria-labelledby={heading ? id : undefined} data-slot="kepil-labels" className={cn("grid gap-4", className)}>
      {heading && (
        <h3 id={id} className="text-h3">
          {t("kepilH")}
        </h3>
      )}
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        {(["op", "side"] as const).map((card) => (
          <GlassCard key={card} variant="solid" spotlight={false} data-card={card} className="p-4 md:p-6">
            <LabelBody card={card} title={t(`${card}.h`)} titleAs={level} titleVisible />
          </GlassCard>
        ))}
      </div>
    </div>
  );
}
