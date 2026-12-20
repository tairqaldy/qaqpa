// Pure helpers for the /creators setup tour (no React): the bot's price rule, the step counter, the Mini App URL.

export const STEP_COUNT = 5;
/** The bot's own quick prices (apps/server/src/bot/setup.ts PRICE_PRESETS), in tenge. */
export const PRICE_PRESETS = [1000, 2000, 5000] as const;
export const PRICE_MIN = 100;
export const PRICE_MAX = 1_000_000;
export const DEFAULT_PRICE = 2000;
export type Period = "monthly" | "lifetime";

/** A clearly fake join link: the bot sends a Telegram invite link (t.me/+code). */
export const SAMPLE_LINK = "https://t.me/+SampleLink0000";
export const STEP_KEY = "qaqpa:creator-step";

/** The bot's rule (setup.bad_price): a whole number of tenge from 100 to 1 000 000. Spaces are ignored; anything else is null. */
export function parsePrice(raw: string): number | null {
  const s = raw.replace(/[\s\u00a0\u202f]/g, "");
  if (!/^\d{1,7}$/.test(s)) return null;
  const n = Number(s);
  return n >= PRICE_MIN && n <= PRICE_MAX ? n : null;
}

export function clampStep(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(STEP_COUNT - 1, Math.max(0, Math.trunc(n)));
}

/** Next is blocked on the price step (index 2) until the price is valid. */
export function canAdvance(step: number, priceValid: boolean): boolean {
  return step < STEP_COUNT - 1 && (step !== 2 || priceValid);
}

/** The real Mini App creator screen for this setup. `newcreator` is the persona whose channel has no members yet. */
export function miniAppSrc(price: number, period: Period, theme: "light" | "dark", paid = false): string {
  return `/tg?mock=newcreator&screen=creator&frame=1&price=${price}&period=${period}&theme=${theme}${paid ? "&paid=1" : ""}`;
}
