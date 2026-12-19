"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/** A labelled value with a copy button. `value` is what goes to the clipboard; `display` is what people read. */
export function CopyField({
  label,
  value,
  display,
  className,
}: {
  label: string;
  value: string;
  display?: React.ReactNode;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(`${label} copied`);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      toast.error("Couldn't copy. Select the text and copy it by hand.");
    }
  }
  return (
    <div className={cn("grid gap-1", className)}>
      <span className="text-[12.5px] text-ink-3">{label}</span>
      <button
        type="button"
        onClick={copy}
        aria-label={`Copy ${label.toLowerCase()}`}
        className="flex w-full min-w-0 items-center gap-2 rounded-xl border border-stroke bg-glass px-3 py-2.5 text-left transition-colors hover:border-stroke-strong"
      >
        <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] select-all">{display ?? value}</span>
        {copied ? <Check className="size-4 shrink-0 text-gold-ink" aria-hidden /> : <Copy className="size-4 shrink-0 text-ink-2" aria-hidden />}
      </button>
    </div>
  );
}
