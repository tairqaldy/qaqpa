"use client";

// "Report a problem" sheet (.loop/web/miniapp-spec.md §1.2 `problem`): one textarea (at most 1000 characters)
// and the note that the money stays held. The send action is Telegram's MainButton ("Send to Kepil"); while the
// text is not empty, closing the Mini App asks first (§2.6, wired by the deal screen). The button stays off until
// the text has PROBLEM_MIN characters.

import { useId, type ReactNode } from "react";
import { Tray } from "@/components/primitives/tray";
import { useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";
import { NoteField } from "./note-field";

export const PROBLEM_MAX = 1000;
/** "Send to Kepil" stays off until the text says at least this much: an empty report freezes money for nothing. */
export const PROBLEM_MIN = 10;

export function ProblemSheet({
  open,
  onOpenChange,
  text,
  onText,
  footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  text: string;
  onText: (text: string) => void;
  /** The action in the page where Telegram draws no MainButton (a plain browser). */
  footer?: ReactNode;
}) {
  const t = useT(tg);
  const id = useId();
  return (
    <Tray open={open} onOpenChange={onOpenChange} title={t("sheets.problem.title")} footer={footer}>
      <div className="grid gap-4 pt-1 pb-2">
        <NoteField
          id={id}
          label={t("sheets.problem.label")}
          placeholder={t("sheets.problem.placeholder")}
          value={text}
          onChange={onText}
          max={PROBLEM_MAX}
          rows={5}
          hint={text.trim().length < PROBLEM_MIN ? t("sheets.problem.min", { n: PROBLEM_MIN }) : null}
        />
        <p className="text-small text-pretty text-ink-2">{t("sheets.problem.note")}</p>
      </div>
    </Tray>
  );
}
