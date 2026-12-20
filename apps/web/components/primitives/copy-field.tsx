"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { common } from "@/lib/i18n/common";
import { useT } from "@/lib/i18n";
import { addressGroups, zecForWallet } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Money } from "./money";

const ADDRESS = /^(u1|utest1|zs1|ztestsapling1|t1|t3|tm|tex1|textest1)[0-9a-z]{20,}$/i;

/** Address in reading groups, as AddressField shows it on the pay screens (lib/format addressGroups: the network
 *  prefix such as "utest1" as one group, then groups of 4). The gaps are margins and the break points <wbr>: no
 *  characters, so selecting the address by hand and copying it gives the raw value too. */
function Grouped({ value, size = 4 }: { value: string; size?: number }) {
  const parts = addressGroups(value, size);
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          <span className={i < parts.length - 1 ? "mr-[0.4ch]" : undefined}>{p}</span>
          {i < parts.length - 1 && <wbr />}
        </span>
      ))}
    </>
  );
}

/**
 * A labelled value with its own copy button (contract: never truncate an address on pay screens).
 * - kind "address" (picked automatically for Zcash addresses): the full value in Geist Mono, shown in
 *   groups of 4 so it wraps between groups and can be checked against the bot message.
 * - kind "amount": the value through <Money> (unit from the network). The clipboard gets the plain decimal.
 * - kind "text": mono, wraps anywhere (memos, links, tokens).
 * The clipboard always gets the raw `value`, from the button and from a hand selection + Cmd/Ctrl+C
 * (an address selection is stripped of any whitespace; an amount selection copies the plain decimal).
 * The button says "Copy {label}" to screen readers and is described by the value, so the address or
 * amount is read out too; "Copied" is announced politely.
 */
export function CopyField({
  label,
  value,
  display,
  kind,
  className,
}: {
  label: string;
  value: string;
  /** What people read, if it should differ from the default rendering of `value`. */
  display?: React.ReactNode;
  kind?: "address" | "amount" | "text";
  className?: string;
}) {
  const t = useT(common);
  const id = useId();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const k = kind ?? (ADDRESS.test(value.trim()) ? "address" : "text");

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFailed(false);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      setFailed(true);
    }
  }

  const shown =
    display ?? (k === "address" ? <Grouped value={value} /> : k === "amount" ? <Money zec={value} size="md" /> : value);

  function onCopy(e: React.ClipboardEvent) {
    if (k === "text") return;
    const sel = typeof window !== "undefined" ? (window.getSelection()?.toString() ?? "") : "";
    const out = k === "amount" ? zecForWallet(value) : (sel || value).replace(/[\s\u00A0\u2009\u202F\u200B]/g, "");
    e.preventDefault();
    e.clipboardData.setData("text/plain", out);
  }

  return (
    <div data-slot="copy-field" className={cn("grid gap-1.5", className)}>
      <span className="text-label" id={`${id}-label`}>
        {label}
      </span>
      {/* concentric radii: card 20 outside, 8 px inset, control 12 on the button */}
      <div className="surface flex items-start gap-2 rounded-card p-2 pl-4">
        <span
          id={`${id}-value`}
          onCopy={onCopy}
          className={cn(
            "min-w-0 flex-1 py-3 select-all sm:py-2",
            k === "amount" ? "text-amount" : "text-mono [overflow-wrap:anywhere] text-ink",
          )}
        >
          {shown}
        </span>
        <button
          type="button"
          onClick={copy}
          aria-label={t("button.copyLabel", { label })}
          aria-describedby={`${id}-value`}
          className={cn(
            "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-control px-3 text-small font-medium text-ink-2 transition-colors duration-(--dur-ui) ease-q hover:bg-glass-strong hover:text-ink sm:h-9",
            copied && "text-ink",
          )}
        >
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          <span aria-hidden>{copied ? t("button.copied") : t("button.copy")}</span>
        </button>
      </div>
      <span role="status" aria-live="polite" className={cn("text-small", failed ? "text-danger" : "sr-only")}>
        {failed ? t("error.copyFailed") : copied ? t("button.copied") : ""}
      </span>
    </div>
  );
}
