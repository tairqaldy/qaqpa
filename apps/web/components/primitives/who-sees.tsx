"use client";

// WhoSees (flow spec §1.4, §3.15, §4.13, R18, R35, job F4): a pill, "Shielded · who sees what" (Shield 14),
// that opens a Tray listing each party: its name (text-h3), the one-line summary, then "Sees: …" (Eye 14)
// and "Doesn't see: …" (EyeOff 14). Two columns (name | lines) once the tray body is 24rem wide.
// After payment the pill reads "Who saw this payment".
//
// Every party text is a content key (lib/i18n/content.ts privacy.parties.*, word for word from
// docs/privacy.md; the Kazakh comes through lib/i18n/flow/trays.ts). Each kind lists only the keys that
// concern it, so a pass tray doesn't talk about deal addresses:
//   pass: chain, telegram, creator, server, then "Privacy in full"
//   deal: chain, telegram, kepil, ai (the terms card was drafted by AI), the sides paragraph,
//         "Links are keys" (a deal link opens the deal for whoever has it), then "Privacy in full"

import { useId, useState } from "react";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, KeyRound, Shield } from "lucide-react";
import { Tray } from "@/components/primitives/tray";
import { Button } from "@/components/ui/button";
import { useT, type Path } from "@/lib/i18n";
import { trays, whoSeesCopy, type PartyId, type PrivacyParties, type WhoSeesCopy } from "@/lib/i18n/flow/trays";
import { cn } from "@/lib/utils";

export type WhoSeesKind = "pass" | "deal";

type KeysOf<P extends PartyId, F extends "sees" | "never"> = PrivacyParties[P] extends Record<F, infer S> ? keyof S : never;
type Row<P extends PartyId> = {
  id: P;
  sees: readonly KeysOf<P, "sees">[];
  never: readonly KeysOf<P, "never">[];
};
type AnyRow = { [P in PartyId]: Row<P> }[PartyId];

const row = <P extends PartyId>(r: Row<P>): AnyRow => r as unknown as AnyRow;

/** Which content keys each tray shows, in order (§3.15, §4.13). */
export const WHO_SEES_ROWS: Record<WhoSeesKind, AnyRow[]> = {
  pass: [
    row({ id: "chain", sees: ["tx", "fee"], never: ["sender", "receiver", "amount", "memo"] }),
    row({ id: "telegram", sees: ["join", "price", "seen", "links", "end"], never: ["wallet"] }),
    row({ id: "creator", sees: ["members", "payments", "totals"], never: ["wallet", "tg", "memo"] }),
    row({ id: "server", sees: ["pass", "tg", "memo"], never: ["history", "spend"] }),
  ],
  deal: [
    row({ id: "chain", sees: ["tx", "fee"], never: ["sender", "receiver", "amount", "memo"] }),
    row({ id: "telegram", sees: ["price", "seen", "deal", "txid", "links"], never: ["wallet"] }),
    row({ id: "kepil", sees: ["terms", "tg", "address", "txid"], never: ["balance", "history"] }),
    row({ id: "ai", sees: ["text"], never: ["records"] }), // the typed text goes unfiltered, so only our own records are ruled out
  ],
};

/** A no-break space before the dot, so a wrapped line never starts with "·". */
const SEP = "\u00a0· ";

export interface WhoSeesProps {
  kind: WhoSeesKind;
  /** After payment: the pill reads "Who saw this payment". */
  after?: boolean;
  /** Open on mount (preview routes). */
  defaultOpen?: boolean;
  className?: string;
}

export function WhoSees({ kind, after = false, defaultOpen = false, className }: WhoSeesProps) {
  const t = useT(trays);
  const p = useT(whoSeesCopy);
  const [open, setOpen] = useState(defaultOpen);
  const linksId = useId();
  const k = (key: string) => p(key as Path<WhoSeesCopy>);

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        data-who-sees={kind}
        className={cn("rounded-full px-3.5 text-ink-2 hover:text-ink", className)}
      >
        <Shield aria-hidden className="size-3.5" />
        {after ? t("whoSees.pillAfter") : t("whoSees.pill")}
      </Button>

      <Tray
        open={open}
        onOpenChange={setOpen}
        title={t(`whoSees.title.${kind}`)}
        footer={
          <Button asChild variant="secondary" className="w-full sm:w-auto">
            <Link href="/privacy" transitionTypes={["nav-forward"]}>
              {t("whoSees.full")}
              <ArrowRight aria-hidden />
            </Link>
          </Button>
        }
      >
        <ul className="grid" data-who-sees-list={kind}>
          {WHO_SEES_ROWS[kind].map((r, i) => (
            <li
              key={r.id}
              data-party={r.id}
              className={cn("grid gap-x-5 gap-y-2 py-4 @sm:grid-cols-[8.5rem_minmax(0,1fr)]", i > 0 && "border-t border-stroke", i === 0 && "pt-1")}
            >
              <h3 className="text-h3 text-ink">{k(`parties.${r.id}.name`)}</h3>
              <div className="grid min-w-0 gap-2 text-small">
                <p className="text-ink-2">{k(`parties.${r.id}.summary`)}</p>
                <Line icon={<Eye aria-hidden className="size-3.5" />} label={t("whoSees.sees")}>
                  {(r.sees as readonly string[]).map((s) => k(`parties.${r.id}.sees.${s}`)).join(SEP)}
                </Line>
                <Line icon={<EyeOff aria-hidden className="size-3.5" />} label={t("whoSees.never")}>
                  {(r.never as readonly string[]).map((s) => k(`parties.${r.id}.never.${s}`)).join(SEP)}
                </Line>
              </div>
            </li>
          ))}
        </ul>

        {kind === "deal" && (
          <div className="mt-1 grid gap-4 border-t border-stroke pt-4">
            <p className="text-small text-ink-2">{k("sides")}</p>
            <section aria-labelledby={linksId} className="surface grid gap-1.5 p-4">
              <h3 id={linksId} className="flex items-center gap-2 text-h3 text-ink">
                <KeyRound aria-hidden className="size-4 shrink-0" />
                {k("links.title")}
              </h3>
              <p className="text-small text-ink-2">{k("links.body")}</p>
            </section>
          </div>
        )}
      </Tray>
    </>
  );
}

function Line({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <p className="grid grid-cols-[0.875rem_minmax(0,1fr)] items-baseline gap-2">
      <span className="translate-y-[2px] self-start pt-px text-ink-2">{icon}</span>
      <span className="text-ink">
        <span className="text-ink-2">{label}: </span>
        {children}
      </span>
    </p>
  );
}
