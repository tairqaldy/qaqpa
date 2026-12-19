"use client";

// The textarea of the problem and delivered sheets: a label, the field (16 px text, so iOS doesn't zoom), and a
// counter that turns to the attention style near the limit. The value is cut at `max`. An optional `hint` on the
// counter's line says what the field still needs ("At least 10 characters").

import { useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";
import { cn } from "@/lib/utils";

export function NoteField({
  id,
  label,
  placeholder,
  value,
  onChange,
  max,
  rows = 4,
  hint,
}: {
  id: string;
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  max: number;
  rows?: number;
  /** A short requirement under the field, left of the counter; shown while it is not met. */
  hint?: string | null;
}) {
  const t = useT(tg);
  const near = value.length >= max * 0.9;
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-small font-medium text-ink">
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        rows={rows}
        maxLength={max}
        placeholder={placeholder}
        aria-describedby={hint ? `${id}-hint ${id}-count` : `${id}-count`}
        onChange={(e) => onChange(e.target.value.slice(0, max))}
        className={cn(
          "surface min-h-24 w-full resize-none rounded-control px-3.5 py-3 text-base leading-normal text-ink placeholder:text-ink-3",
          "outline-none focus-visible:border-ink focus-visible:outline-2 focus-visible:outline-offset-2",
        )}
      />
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <p id={`${id}-hint`} className="min-w-0 text-label text-ink-2">
          {hint}
        </p>
        <p id={`${id}-count`} className={cn("shrink-0 text-label tabular-nums", near ? "text-ink" : "text-ink-3")}>
          {t("sheets.count", { n: value.length, max })}
        </p>
      </div>
    </div>
  );
}
