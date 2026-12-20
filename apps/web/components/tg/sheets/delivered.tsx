"use client";

// "Mark delivered" sheet (.loop/web/miniapp-spec.md §1.2 `delivered`): an optional note for the buyer (at most
// 200 characters). The action is Telegram's MainButton ("Mark delivered").

import { useId, type ReactNode } from "react";
import { Tray } from "@/components/primitives/tray";
import { useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";
import { NoteField } from "./note-field";

export const DELIVERED_NOTE_MAX = 200;

export function DeliveredSheet({
  open,
  onOpenChange,
  note,
  onNote,
  footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  note: string;
  onNote: (note: string) => void;
  /** The action in the page where Telegram draws no MainButton (a plain browser). */
  footer?: ReactNode;
}) {
  const t = useT(tg);
  const id = useId();
  return (
    <Tray open={open} onOpenChange={onOpenChange} title={t("sheets.delivered.title")} description={t("sheets.delivered.body")} footer={footer}>
      <div className="grid gap-4 pt-1 pb-2">
        <NoteField
          id={id}
          label={t("sheets.delivered.label")}
          placeholder={t("sheets.delivered.placeholder")}
          value={note}
          onChange={onNote}
          max={DELIVERED_NOTE_MAX}
          rows={3}
        />
      </div>
    </Tray>
  );
}
