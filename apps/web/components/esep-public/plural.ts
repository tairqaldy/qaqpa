// "1 payment" / "3 payments": the dictionary keeps a `one` and an `other` form wherever English counts something.
// Russian and Kazakh phrase those lines so that one text fits every number ("Платежей: 3"), and give it for both.
import { plural, type Lang } from "@/lib/i18n";

/** The dictionary form for `n` in `lang`: t(`order.rows.${form(lang, n)}`, { n }). */
export function form(lang: Lang, n: number): "one" | "other" {
  return plural(lang, n, { one: "one", other: "other" }) === "one" ? "one" : "other";
}
