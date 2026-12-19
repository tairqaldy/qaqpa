// Money helpers. Integers only: zat (1 ZEC = 1e8 zat) and tiyn (1 KZT = 100 tiyn).
// Values are JS numbers; every value we handle is far below 2^53 (all ZEC ever = 2.1e15 zat).
// Rates are integers in micros (rate × 1e6).

export const ZAT_PER_ZEC = 100_000_000;

export function assertZat(n: number, what = "amount"): number {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error(`${what} must be a non-negative safe integer, got ${n}`);
  return n;
}

/** 632766 -> "0.00632766", 5000000 -> "0.05", 100000000 -> "1". Exact, no float. */
export function zatToZec(zat: number): string {
  assertZat(zat);
  const i = Math.floor(zat / ZAT_PER_ZEC);
  const f = String(zat % ZAT_PER_ZEC).padStart(8, "0").replace(/0+$/, "");
  return f ? `${i}.${f}` : `${i}`;
}

/** "0.05" -> 5000000. Rejects more than 8 decimals, signs, exponents and junk. */
export function zecToZat(zec: string): number {
  const m = /^(\d{1,8})(?:\.(\d{1,8}))?$/.exec(zec.trim());
  if (!m) throw new Error(`invalid ZEC amount: ${zec}`);
  return Number(m[1]) * ZAT_PER_ZEC + Number((m[2] ?? "").padEnd(8, "0"));
}

/** zecd returns amounts as JSON numbers with 8 decimals. */
export function rpcAmountToZat(amount: number): number {
  return Math.round(amount * ZAT_PER_ZEC);
}

/** 200000 -> "2000.00" */
export function tiynToKzt(tiyn: number): string {
  if (!Number.isSafeInteger(tiyn)) throw new Error(`invalid tiyn ${tiyn}`);
  const sign = tiyn < 0 ? "-" : "";
  const a = Math.abs(tiyn);
  return `${sign}${Math.floor(a / 100)}.${String(a % 100).padStart(2, "0")}`;
}

export function kztToTiyn(kzt: string): number {
  const m = /^(\d{1,13})(?:\.(\d{1,2}))?$/.exec(kzt.trim());
  if (!m) throw new Error(`invalid KZT amount: ${kzt}`);
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

/** micros -> decimal string with up to 6 places: 678870000 -> "678.87" */
export function microsToDecimal(micros: number): string {
  const i = Math.floor(micros / 1e6);
  const f = String(micros % 1e6).padStart(6, "0").replace(/0+$/, "");
  return f ? `${i}.${f}` : `${i}`;
}

/** "678.87" -> 678870000 */
export function decimalToMicros(s: string | number): number {
  const str = typeof s === "number" ? s.toFixed(6) : s.trim();
  const m = /^(\d+)(?:\.(\d+))?$/.exec(str);
  if (!m) throw new Error(`invalid rate ${s}`);
  return Number(m[1]) * 1e6 + Number((m[2] ?? "").slice(0, 6).padEnd(6, "0"));
}

/**
 * Quote: zat = ceil(price_tiyn / 100 / (zec_usd × usd_kzt) × 1e8).
 * With micros: zat = ceil(price_tiyn × 1e8 × 1e12 / (100 × zecUsdMicros × usdKztMicros)).
 */
export function quoteZat(priceTiyn: number, zecUsdMicros: number, usdKztMicros: number): number {
  const num = BigInt(priceTiyn) * 10n ** 8n * 10n ** 12n;
  const den = 100n * BigInt(zecUsdMicros) * BigInt(usdKztMicros);
  if (den === 0n) throw new Error("rate is zero");
  return Number((num + den - 1n) / den);
}

/** Value of zat in tiyn at the given rates, rounded half up: zat / 1e8 × zec_usd × usd_kzt × 100. */
export function zatToTiyn(zat: number, zecUsdMicros: number, usdKztMicros: number): number {
  const num = BigInt(zat) * BigInt(zecUsdMicros) * BigInt(usdKztMicros) * 100n;
  const den = 10n ** 8n * 10n ** 12n;
  return Number((num + den / 2n) / den);
}

/** Kepil fee: max(ceil(price × bps / 10 000), min). */
export function dealFeeZat(priceZat: number, feeBps: number, minFeeZat: number): number {
  assertZat(priceZat, "price");
  const fee = Number((BigInt(priceZat) * BigInt(feeBps) + 9_999n) / 10_000n);
  return Math.max(fee, minFeeZat);
}

/** Unix seconds -> "2026-12-19T11:30:00Z" */
export function iso(sec: number): string;
export function iso(sec: number | null | undefined): string | null;
export function iso(sec: number | null | undefined): string | null {
  if (sec === null || sec === undefined) return null;
  return new Date(sec * 1000).toISOString().replace(".000Z", "Z");
}

/** The calendar date in Asia/Almaty (UTC+5, no DST) for a Unix time: "2026-12-19". */
export function almatyDate(sec: number): string {
  return new Date((sec + 5 * 3600) * 1000).toISOString().slice(0, 10);
}
