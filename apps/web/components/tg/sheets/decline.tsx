"use client";

// "Decline this deal?" sheet (.loop/web/miniapp-spec.md §1.2 `decline`): one sentence; the action is Telegram's
// MainButton in the destructive colours (#f87171 on #0a0a0a).

import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { Tray } from "@/components/primitives/tray";
import { useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";

export function DeclineSheet({
  open,
  onOpenChange,
  dealId,
  footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dealId: number;
  /** The action in the page where Telegram draws no MainButton (a plain browser). */
  footer?: ReactNode;
}) {
  const t = useT(tg);
  return (
    <Tray open={open} onOpenChange={onOpenChange} title={t("sheets.decline.title")} footer={footer}>
      <div className="grid gap-4 pt-1 pb-3">
        <p className="grid grid-cols-[1rem_minmax(0,1fr)] items-start gap-2.5 rounded-control border border-danger/45 p-3.5 text-body text-pretty text-ink">
          <AlertTriangle aria-hidden className="mt-1 size-4 shrink-0 text-danger" />
          <span>
            <span className="font-medium">{t("deal.title", { id: dealId })}</span>
            {" · "}
            {t("sheets.decline.body")}
          </span>
        </p>
      </div>
    </Tray>
  );
}
