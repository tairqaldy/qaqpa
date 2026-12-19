// Shared SQL seeding for the W-AI tests.
import type { Ctx } from "../src/ports.ts";
import { run } from "../src/db.ts";
import { zatToTiyn } from "../src/money.ts";

export const T0 = 1797674400; // 2026-12-19T10:00:00Z, 15:00 Almaty

export function seedPlan(ctx: Ctx, title = "Design club", priceTiyn = 200_000): number {
  return run(ctx.db, "INSERT INTO plans(slug, title, chat_id, price_tiyn, period_sec, grace_sec, max_periods, created_at) VALUES (?,?,?,?,?,?,?,?)",
    `plan-${title}`, title, "-100123", priceTiyn, 30 * 86400, 86400, 3, T0).lastId;
}

export function seedPass(ctx: Ctx, planId: number, addrIndex: number, status = "active", expiresAt: number | null = T0 + 86400 * 10): number {
  return run(ctx.db, "INSERT INTO passes(plan_id, addr_index, address, token, status, expires_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
    planId, addrIndex, `utest1address${addrIndex}`, `tok${addrIndex}`, status, expiresAt, T0, T0).lastId;
}

export function seedReceipt(ctx: Ctx, o: { passId?: number | null; zat: number; at?: number; confs?: number; wallet?: string; dealId?: number | null; txid?: string; memo?: string | null; valued?: boolean }): void {
  const zecUsd = 678_870_000, usdKzt = 465_590_000;
  const at = o.at ?? T0;
  run(ctx.db,
    `INSERT INTO receipts(wallet, txid, vout, addr_index, pass_id, deal_id, zat, confirmations, seen_at, mined_at, memo, value_tiyn, zec_usd_micros, usd_kzt_micros, rate_date, rate_stale, applied, simulated)
     VALUES (?,?,0,?,?,?,?,?,?,?,?,?,?,?,?,0,1,0)`,
    o.wallet ?? "watch", o.txid ?? `tx-${Math.random().toString(36).slice(2)}-secret`, null, o.passId ?? null, o.dealId ?? null, o.zat, o.confs ?? 3, at, o.confs === 0 ? null : at,
    o.memo ?? null, o.valued === false ? null : zatToTiyn(o.zat, zecUsd, usdKzt), o.valued === false ? null : zecUsd, o.valued === false ? null : usdKzt, "2026-12-19");
}

export function seedEvent(ctx: Ctx, type: string, ts = T0, passId: number | null = null): void {
  run(ctx.db, "INSERT INTO events(ts, type, pass_id) VALUES (?,?,?)", ts, type, passId);
}

export function seedDealWithRelease(ctx: Ctx, o: { priceZat: number; feeZat: number; confirmedAt?: number; status?: string }): number {
  const id = run(ctx.db,
    `INSERT INTO deals(seller_token, buyer_token, kind, terms_json, price_zat, fee_zat, created_by, addr_index, address, status, funded_zat, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    `st${Math.random()}`, `bt${Math.random()}`, "service", "{}", o.priceZat, o.feeZat, "seller", 1001 + Math.floor(Math.random() * 1e6), "utest1escrowaddr", o.status ?? "released", o.priceZat, T0, T0).lastId;
  run(ctx.db, "INSERT INTO deal_payouts(deal_id, kind, to_ua, zat, memo, status, created_at, confirmed_at) VALUES (?,?,?,?,?,?,?,?)",
    id, "release", "utest1payout", o.priceZat - o.feeZat, `Kepil ${id} release`, "confirmed", o.confirmedAt ?? T0, o.confirmedAt ?? T0);
  return id;
}
