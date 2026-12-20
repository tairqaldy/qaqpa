// Dates on the Esep pages. Chrome ships no Kazakh month names: Intl kk-KZ formats a month as "M12" ("M12 20, 06:56"),
// while Node prints "20 жел.", so tests never see it. For kk the day and month come from formatToParts and the month
// is spelled out here; en and ru keep lib/format.ts formatDateTime. The same gap in formatDateTime itself is handed
// to the shell owner (it is shared); once fixed there, esepDateTime can go.
import { formatDateTime, formatTime } from "@/lib/format";
import type { Lang } from "@/lib/i18n";

/** CLDR's short Kazakh months, as Node's ICU prints them. */
const KK_MON = ["қаң.", "ақп.", "нау.", "сәу.", "мам.", "мау.", "шіл.", "там.", "қыр.", "қаз.", "қар.", "жел."];

const dayMonth = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Almaty", day: "numeric", month: "numeric" });

/** "2026-12-20T01:56:00Z" → en "20 Dec, 06:56", ru "20 дек., 06:56", kk "20 жел., 06:56" (Astana time). */
export function esepDateTime(iso: string, lang: Lang): string {
  if (lang !== "kk") return formatDateTime(iso, lang);
  const parts = dayMonth.formatToParts(new Date(iso));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return `${get("day")} ${KK_MON[get("month") - 1]}, ${formatTime(iso)}`;
}
