"use client";

import { useId, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, ExternalLink, Gauge, X } from "lucide-react";
import { FAUCET_URL } from "@/components/content/links";
import { Button } from "@/components/ui/button";
import { useT, type Path } from "@/lib/i18n";
import { start } from "@/lib/i18n/start";
import { cn } from "@/lib/utils";
import { checkAddress, type AddressProblem, type Receiver } from "@/lib/zaddr";
import { CheckRow, Note } from "./step";

export const ERR: Record<Exclude<AddressProblem, "empty">, Path<typeof start.en>> = {
  "wrong-network": "coins.err.wrongNetwork",
  transparent: "coins.err.transparent",
  sapling: "coins.err.sapling",
  tex: "coins.err.tex",
  "mixed-case": "coins.err.mixedCase",
  "bad-char": "coins.err.badChar",
  "too-short": "coins.err.tooShort",
  checksum: "coins.err.checksum",
  malformed: "coins.err.malformed",
  unknown: "coins.err.unknown",
};

export function CoinsStep({
  checked,
  onCheck,
  onValidAddress,
}: {
  checked: boolean;
  onCheck: (v: boolean) => void;
  onValidAddress: () => void;
}) {
  const t = useT(start);
  return (
    <>
      <p className="text-body text-ink-2">{t("coins.lead")}</p>
      <p className="text-small">
        <dfn className="font-medium text-ink not-italic">{t("coins.uaTerm")}</dfn>: {t("coins.uaBody")}
      </p>

      <ol className="grid gap-3">
        {(["coins.how1", "coins.how2", "coins.how3"] as const).map((k, i) => (
          <li key={k} className="grid grid-cols-[24px_1fr] items-start gap-3">
            <span aria-hidden className="grid size-6 place-items-center rounded-full bg-glass-strong text-label font-semibold text-ink-2 tabular-nums">
              {i + 1}
            </span>
            <span className="text-body text-ink">{t(k)}</span>
          </li>
        ))}
      </ol>

      <div>
        <Button asChild variant="secondary" size="lg">
          <a href={FAUCET_URL} target="_blank" rel="noopener noreferrer">
            {t("coins.faucet")}
            <ExternalLink aria-hidden className="size-4 text-ink-3" />
            <span className="sr-only"> ({t("wallet.external")})</span>
          </a>
        </Button>
      </div>

      <Note icon={<Gauge />}>{t("coins.limit")}</Note>

      <AddressCheck onValid={onValidAddress} />

      <CheckRow checked={checked} onChange={onCheck}>
        {t("coins.confirm")}
      </CheckRow>
    </>
  );
}

/**
 * Paste an address, see at once whether it is a testnet Unified Address. Runs only in this browser:
 * the value lives in this component's state, is never stored, never put in a URL, never sent.
 */
function AddressCheck({ onValid }: { onValid: () => void }) {
  const t = useT(start);
  const id = useId();
  const [value, setValue] = useState("");
  const result = useMemo(() => (value.trim() ? checkAddress(value, "testnet") : null), [value]);

  const receivers = (list: Receiver[]) => {
    const shielded = [list.includes("orchard") && "Orchard", list.includes("sapling") && "Sapling"].filter(Boolean);
    if (!shielded.length) return t("coins.noShielded");
    const head = t("coins.shieldedVia", { list: shielded.join(", ") });
    return list.includes("transparent") ? `${head} ${t("coins.alsoT")}` : head;
  };

  function change(v: string) {
    setValue(v);
    const r = v.trim() ? checkAddress(v, "testnet") : null;
    if (r?.ok) onValid();
  }

  return (
    <div className="grid gap-2.5 rounded-control border border-stroke p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <label htmlFor={`${id}-in`} className="text-body font-medium text-ink">
          {t("coins.checkTitle")} <span className="text-small text-ink-2">({t("coins.optional")})</span>
        </label>
      </div>
      <div className="relative">
        <textarea
          id={`${id}-in`}
          value={value}
          onChange={(e) => change(e.target.value)}
          rows={3}
          placeholder={t("coins.placeholder")}
          aria-describedby={`${id}-hint ${id}-res`}
          aria-invalid={result && !result.ok ? true : undefined}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          inputMode="text"
          // 16 px on phones: iOS Safari zooms into any field set smaller than that.
          className={cn(
            "block min-h-[96px] w-full resize-none [field-sizing:content] rounded-control border border-stroke bg-surface-2 py-2.5 pr-11 pl-3.5 text-mono break-all text-ink shadow-[inset_0_1px_0_rgba(0,0,0,0.12)] max-sm:text-[16px]",
            "transition-[border-color] duration-(--dur-ui) ease-q placeholder:text-ink-3 hover:border-stroke-strong focus-visible:border-ink focus-visible:outline-offset-1",
            result && !result.ok && "border-danger",
          )}
        />
        {value && (
          <button
            type="button"
            onClick={() => setValue("")}
            aria-label={t("coins.clear")}
            className="absolute top-1 right-1 grid size-10 place-items-center rounded-chip text-ink-2 transition-colors hover:bg-glass-strong hover:text-ink"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>
      <p id={`${id}-hint`} className="text-small">
        {t("coins.checkHint")}
      </p>
      <div id={`${id}-res`} aria-live="polite" className="min-h-0">
        {result?.ok && (
          <p className="flex animate-rise items-start gap-2 text-body text-ink">
            <CheckCircle2 className="mt-[3px] size-4 shrink-0" aria-hidden />
            <span>
              {t("coins.ok")} {receivers(result.receivers)}
            </span>
          </p>
        )}
        {result && !result.ok && result.reason !== "empty" && (
          <p className="flex animate-rise items-start gap-2 rounded-control border border-danger/60 px-3 py-2.5 text-body text-danger">
            <AlertCircle className="mt-[3px] size-4 shrink-0" aria-hidden />
            <span>{t(ERR[result.reason])}</span>
          </p>
        )}
      </div>
    </div>
  );
}
