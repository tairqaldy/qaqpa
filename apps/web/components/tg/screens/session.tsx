"use client";

// The Mini App's full-screen states (.loop/web/miniapp-spec.md §1.3): an old session or a sign-in the server
// can't check (close Qaqpa and open it again from the bot), a failed load (Try again), not found, and the
// creator-only view. Each is the page's only content, so its title is the page's h1 (EmptyState's look, which
// stops at h2). Pure: props in, UI out.

import type { ReactNode } from "react";
import { AlertTriangle, KeyRound, Lock, SearchX, WifiOff, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";

/** EmptyState's card, with the title as the page's h1. */
function FullState({ icon: Icon, title, body, children }: { icon: LucideIcon; title: string; body?: string; children?: ReactNode }) {
  return (
    <div data-slot="empty-state" className="surface flex min-h-[280px] flex-col items-center justify-center px-6 py-8 text-center">
      <span aria-hidden className="glass-strong grid size-12 shrink-0 place-items-center rounded-full text-ink">
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <h1 className="mt-4 text-h2 text-ink">{title}</h1>
      {body && <p className="mt-2 max-w-[44ch] text-body text-ink-2">{body}</p>}
      {children && <div className="mt-6 grid w-full justify-items-center gap-2">{children}</div>}
    </div>
  );
}

/**
 * 401 `expired` or `invalid` (and `missing` inside Telegram): only reopening from the bot helps. The main button
 * closes Qaqpa (since Bot API 7.0, opening the bot's chat keeps the Mini App open); "Open the bot" stays as text.
 * Without `onClose` (a plain browser: no Telegram to close) "Open the bot" is the main button.
 */
export function SessionScreen({ reason, onClose, onBot }: { reason: "expired" | "invalid"; onClose?: () => void; onBot: () => void }) {
  const t = useT(tg);
  return (
    <div className="grid min-h-full content-center py-6">
      <FullState icon={KeyRound} title={t("states.signInTitle")} body={t(reason === "expired" ? "states.sessionOld" : "states.badSignIn")}>
        {onClose && (
          <Button size="lg" className="w-full max-w-72" onClick={onClose}>
            {t("states.close")}
          </Button>
        )}
        <Button variant={onClose ? "ghost" : "primary"} size="lg" className="w-full max-w-72" onClick={onBot}>
          {t("home.notLinkedCta")}
        </Button>
      </FullState>
    </div>
  );
}

export type StateKind = "error" | "offline" | "notFound" | "forbidden";

const ICON = { error: AlertTriangle, offline: WifiOff, notFound: SearchX, forbidden: Lock } as const;

/** A load that failed, a missing record, or the creator's view for someone else. */
export function StateScreen({ kind, onRetry, onHome }: { kind: StateKind; onRetry?: () => void; onHome?: () => void }) {
  const t = useT(tg);
  const title = kind === "error" ? t("states.errorTitle") : kind === "offline" ? t("states.offline") : kind === "notFound" ? t("states.notFound") : t("states.forbidden");
  const body = kind === "error" ? t("states.errorBody") : undefined;
  const action =
    onRetry && (kind === "error" || kind === "offline") ? (
      <Button variant="secondary" size="lg" className="min-w-44" onClick={onRetry}>
        {t("states.retry")}
      </Button>
    ) : onHome ? (
      <Button variant="secondary" size="lg" className="min-w-44" onClick={onHome}>
        {t("states.home")}
      </Button>
    ) : null;
  return (
    <div className="grid min-h-[60dvh] content-center py-6">
      <FullState icon={ICON[kind]} title={title} body={body}>
        {action}
      </FullState>
    </div>
  );
}
