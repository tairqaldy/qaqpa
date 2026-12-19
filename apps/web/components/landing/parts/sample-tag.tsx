"use client";

import { StatusChip } from "@/components/primitives/status-chip";
import { useT } from "@/lib/i18n";
import { shared } from "@/lib/i18n/landing/shared";

/**
 * The "Sample" chip next to every invented figure on the landing (spec §1.9): Sample / Пример / Үлгі.
 * A neutral outline chip, never gold (gold means confirmed money only). It never changes, so it skips
 * StatusChip's entrance rise (§1.3: no entrance reveals); `!` because tailwind-merge keeps animate-rise.
 */
export function SampleTag() {
  const t = useT(shared);
  return <StatusChip tone="neutral" label={t("sample")} className="animate-none!" />;
}
