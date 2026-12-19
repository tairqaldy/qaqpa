"use client";

// The deal page's state card once a problem is reported (flow spec §4.8, W43; job D5). Pure: props in, UI out.
// Renders for `view.card === "problem"` (status disputed). The head's chip says "Problem reported" in the attention
// tone (white text, AlertCircle, never red). Kepil still holds the money, so the card starts with "Kepil holds".
//
//   A service (the buyer pressed "There's a problem" in the bot; there is no problem form on the page), titled
//   "The operator decides" (the chip right above already says "Problem reported"):
//     buyer   "You reported a problem {2 h ago}." + the last line
//     seller  "The buyer reported a problem." + the event's note, quoted, when there is one + the last line
//   A channel or username sale (the bot opened it, `toDisputed` in packages/core/src/deals.ts):
//     both    "The bot couldn't confirm the hand-over" + the bot's note as a sentence (PROBLEM_NOTES) + the last line;
//             a note the page doesn't know is quoted as written.
//   Last line: Kepil keeps the money until the operator decides (release or refund), and the bot tells both sides the
//   result (the notifier sends deal_released / deal_refunded to both). The operator resolves in the dashboard.

import { BOT_HANDLE } from "@/components/content/links";
import { HeldFrame, HeldRise, NoteQuote, Ref, type HeldPartProps } from "@/components/deal/parts/held-card";
import { RelativeClock } from "@/components/primitives/relative-clock";
import { useT } from "@/lib/i18n";
import { dealHeld } from "@/lib/i18n/flow/deal-held";
import { fillTemplate } from "@/lib/i18n/flow/pass-status";

/** The sentence keys of the bot's dispute notes. */
export type ProblemNoteKey = "usernameChanged" | "botRemoved" | "sellerAdmin" | "adminList" | "ownership" | "otherAdmins";

/** The bot's `disputed` event notes, word for word as `toDisputed` writes them, and their sentence (§4.8). */
export const PROBLEM_NOTES: Readonly<Record<string, ProblemNoteKey>> = {
  "username changed": "usernameChanged",
  "bot removed": "botRemoved",
  "seller still an admin at the deadline": "sellerAdmin",
  "admin list unavailable at the deadline": "adminList",
  "ownership unclear at the deadline": "ownership",
  "other admins remain at the deadline": "otherAdmins",
};

/** A bot note's sentence key, or null for a note the page doesn't know (it is then quoted as written). */
export function problemNoteKey(note: string | null | undefined): ProblemNoteKey | null {
  if (!note) return null;
  return PROBLEM_NOTES[note.trim().toLowerCase()] ?? null;
}

export function ProblemCard(props: HeldPartProps) {
  if (props.view.card !== "problem") return null;
  if (props.view.transfer) return <BotProblem {...props} />;
  return props.deal.role === "buyer" ? <BuyerProblem {...props} /> : <SellerProblem {...props} />;
}

function Keeps({ i }: { i: number }) {
  const t = useT(dealHeld);
  return (
    <HeldRise i={i} className="mt-3">
      <p data-slot="problem-keeps" className="prose-width text-body text-pretty text-ink-2">
        {t("problem.keeps")}
      </p>
    </HeldRise>
  );
}

function disputedAt(timeline: HeldPartProps["deal"]["timeline"]): string | null {
  for (let i = timeline.length - 1; i >= 0; i--) if (timeline[i].type === "disputed") return timeline[i].at;
  return null;
}

function BuyerProblem({ deal, now, enter, withChip, headingAs, className }: HeldPartProps) {
  const t = useT(dealHeld);
  const at = disputedAt(deal.timeline);
  return (
    <HeldFrame deal={deal} card="problem" title={t("problem.title")} enter={enter} withChip={withChip} headingAs={headingAs} className={className}>
      <HeldRise i={2} className="mt-2">
        <p className="prose-width text-body text-pretty text-ink">
          {at ? fillTemplate(t("problem.buyer"), { relative: <RelativeClock to={at} now={now} /> }) : t("problem.buyerNoTime")}
        </p>
      </HeldRise>
      <Keeps i={3} />
    </HeldFrame>
  );
}

function SellerProblem({ deal, view, enter, withChip, headingAs, className }: HeldPartProps) {
  const t = useT(dealHeld);
  return (
    <HeldFrame deal={deal} card="problem" title={t("problem.title")} enter={enter} withChip={withChip} headingAs={headingAs} className={className}>
      <HeldRise i={2} className="mt-2">
        <p className="prose-width text-body text-pretty text-ink">{t("problem.seller")}</p>
      </HeldRise>
      {view.problemNote && (
        <HeldRise i={3} className="mt-3">
          <NoteQuote note={view.problemNote} label={t("problem.noteLabel")} />
        </HeldRise>
      )}
      <Keeps i={4} />
    </HeldFrame>
  );
}

function BotProblem({ deal, view, enter, withChip, headingAs, className }: HeldPartProps) {
  const t = useT(dealHeld);
  const key = problemNoteKey(view.problemNote);
  return (
    <HeldFrame deal={deal} card="problem" title={t("problem.botTitle")} enter={enter} withChip={withChip} headingAs={headingAs} className={className}>
      {key ? (
        <HeldRise i={2} className="mt-2">
          <p data-slot="problem-note" data-note={key} className="prose-width text-body text-pretty text-ink">
            {fillTemplate(t(`problem.notes.${key}`), { bot: <Ref>{BOT_HANDLE}</Ref> })}
          </p>
        </HeldRise>
      ) : (
        view.problemNote && (
          <HeldRise i={2} className="mt-3">
            <NoteQuote note={view.problemNote} label={t("problem.botNoteLabel")} />
          </HeldRise>
        )
      )}
      <Keeps i={3} />
    </HeldFrame>
  );
}
