"use client";

// MainButton drawn in the page (.loop/web/miniapp-spec.md §2.4 fallback) where no Telegram client draws it: signed
// launch data opened in a plain browser (docs/miniapp.md §5.2). The same spec drives it as Telegram's button (text,
// enabled, progress, the destructive colour); the look is the house primary Button. PageMainBar pins it to the
// bottom of the scroll area, as Telegram's bar sits at the bottom of the window; a sheet puts it in its footer.

import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MainButtonSpec } from "@/lib/tg/bridge";
import { TG_DESTRUCTIVE } from "@/lib/tg/theme";
import { cn } from "@/lib/utils";

export function PageMainButton({ spec, className }: { spec: MainButtonSpec; className?: string }) {
  const busy = Boolean(spec.progress);
  const off = spec.enabled === false;
  const destructive = spec.color === TG_DESTRUCTIVE.button;
  return (
    <Button
      type="button"
      size="lg"
      variant={destructive ? "destructive" : "primary"}
      data-page-main=""
      disabled={off || busy}
      aria-busy={busy || undefined}
      onClick={() => spec.onClick()}
      className={cn("w-full", className)}
    >
      {busy && <Loader2 aria-hidden className="animate-spin" />}
      <span className="truncate">{spec.text}</span>
    </Button>
  );
}

/** The screen's main button, pinned to the bottom of the scroll area over a fade of the page colour. */
export function PageMainBar({ spec }: { spec: MainButtonSpec }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 -mb-10 bg-[linear-gradient(to_top,var(--bg)_72%,transparent)] px-4 pt-6 pb-4">
      <PageMainButton spec={spec} />
    </div>
  );
}
