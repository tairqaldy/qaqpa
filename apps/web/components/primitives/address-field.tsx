"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { useT } from "@/lib/i18n";
import { payKit } from "@/lib/i18n/flow/pay-kit";
import { cn } from "@/lib/utils";

const COPIED_MS = 1200;

/**
 * "utest1xkzf8m…" → ["utest1", "xkzf", "8m…"]: the network prefix (a Bech32 HRP and its "1": utest1, u1, zs1,
 * ztestsapling1) as one group, so it reads as the wallet shows it, then 4-character groups. For reading only.
 * Bech32 data never holds a "1", so the first "1" after lowercase letters is the separator. A value without such a
 * prefix is plain groups of 4.
 */
export function groups(value: string, size = 4): string[] {
  const prefix = /^[a-z]{1,20}1/.exec(value)?.[0] ?? "";
  const out: string[] = prefix ? [prefix] : [];
  for (let i = prefix.length; i < value.length; i += size) out.push(value.slice(i, i + size));
  return out;
}

/** "Address" → "address" for "Copy address"; leaves acronyms ("QR …") alone. */
function lowerFirst(s: string): string {
  return /^[A-ZА-ЯЁӘҒҚҢӨҰҮҺІ][a-zа-яёәғқңөұүһі]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
}

/**
 * A payment address on a pay screen (flow spec §1.4; contract: mono is never truncated on pay screens).
 *   label (text-label)
 *   [ the full address, Geist Mono 13, line height 1.6, in groups of 4 ] [ copy 44×44 ]
 *   note (text-small)
 * The groups are spans with a 0.3em gap (a thin space's width) and no characters between them, so the
 * address wraps only at a group boundary, never shows "…", and a hand selection copies the raw value
 * (the copy handler also strips any line breaks a browser adds between groups). The button and the title
 * attribute use the raw value; "Copied" is announced politely and the icon is a check for 1200 ms.
 */
export function AddressField({
  label,
  value,
  note,
  className,
}: {
  label: string;
  value: string;
  note?: string;
  className?: string;
}) {
  const t = useT(payKit);
  const id = useId();
  const raw = value.trim();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function copy() {
    try {
      await navigator.clipboard.writeText(raw);
      setFailed(false);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), COPIED_MS);
    } catch {
      setFailed(true);
    }
  }

  // A hand selection copies the raw characters: no gaps, no line breaks between groups.
  function onCopy(e: React.ClipboardEvent) {
    const sel = window.getSelection()?.toString() ?? "";
    const out = (sel || raw).replace(/[\s\u00A0\u2009\u202F\u200B]/g, "");
    e.preventDefault();
    e.clipboardData.setData("text/plain", out);
  }

  const copyLabel = t("address.copy", { label: lowerFirst(label) });

  return (
    <div data-slot="address-field" className={cn("grid min-w-0 gap-2", className)}>
      <span className="text-label" id={`${id}-label`}>
        {label}
      </span>
      <div className="flex items-start">
        <div
          id={`${id}-value`}
          title={raw}
          onCopy={onCopy}
          aria-labelledby={`${id}-label`}
          role="group"
          className="flex min-w-0 flex-1 flex-wrap gap-x-[0.3em] text-mono text-ink select-all [font-variant-ligatures:none]"
          style={{ lineHeight: 1.6 }}
          data-slot="address-value"
        >
          {groups(raw).map((g, i) => (
            <span key={i}>{g}</span>
          ))}
        </div>
        {/* 44×44 hit area; its 14 px of padding is the gap to the text. Pulled up 12 px so the icon sits
            on the first line of the address. */}
        <button
          type="button"
          onClick={copy}
          aria-label={copyLabel}
          title={copyLabel}
          className={cn(
            "-mt-3 inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-2 transition-colors duration-(--dur-ui) ease-q hover:bg-glass-strong hover:text-ink",
            copied && "text-ink",
          )}
        >
          <span className="grid">
            <Copy
              aria-hidden
              className={cn("col-start-1 row-start-1 size-4 transition-opacity duration-(--dur-ui) ease-q", copied && "opacity-0")}
            />
            <Check
              aria-hidden
              className={cn(
                "col-start-1 row-start-1 size-4 opacity-0 transition-opacity duration-(--dur-ui) ease-q",
                copied && "opacity-100",
              )}
            />
          </span>
        </button>
      </div>
      {note && <p className="text-small">{note}</p>}
      <span role="status" aria-live="polite" className={cn("text-small", failed ? "text-danger" : "sr-only")}>
        {failed ? t("address.copyFailed") : copied ? t("address.copied") : ""}
      </span>
    </div>
  );
}
