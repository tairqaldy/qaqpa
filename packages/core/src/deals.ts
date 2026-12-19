// Kepil deals: terms, acceptance, funding, ownership checks, deadlines, DTOs. Owner: W-DEALS.
// Spec: deals.md (state machine §6, money rules §7, data §8, interfaces §9, tests §13).
import type { Ctx, TelegramPort, ZecdClient } from "./ports.ts";
import type { DealAssetDTO, DealDTO, DealEventDTO, DealEventType, DealKind, DealRole, DealStatus } from "./dto.ts";
import { AppError, enqueue, logEvent, newToken } from "./common.ts";
import { all, installTag, kvGet, kvSet, nextAddressIndex, one, run, tx } from "./db.ts";
import { dealFeeZat, iso, tiynToKzt, zatToTiyn, zatToZec } from "./money.ts";
import { zip321 } from "./zip321.ts";
import { insertSimulatedReceipt, pollWallet } from "./receipts.ts";

export interface DealTerms {
  kind: DealKind;
  assetRef: string | null;        // "@channel" for Telegram kinds
  what: string;                   // one line
  priceZat: number;
  deliverBy: number;              // Unix seconds
  acceptance: "bot_owner_check" | "buyer_confirms" | "bot_username_check";
  lang: "ru" | "en" | "kk";
}

export interface DealRow { id: number; seller_token: string; buyer_token: string; invite_code: string | null; kind: string; terms_json: string; asset_ref: string | null; asset_chat_id: string | null; asset_snapshot: string | null; price_zat: number; fee_zat: number; price_tiyn_info: number | null; created_by: string; seller_tg_id: string | null; buyer_tg_id: string | null; seller_accepted: number; buyer_accepted: number; seller_payout_ua: string | null; buyer_refund_ua: string | null; addr_index: number; address: string; status: string; funded_zat: number; pay_by: number | null; deliver_by: number | null; accept_by: number | null; delivered_at: number | null; dispute_json: string | null; created_at: number; updated_at: number }

interface PayoutRow { deal_id: number; kind: string; to_ua: string; zat: number; surplus_to_ua: string | null; surplus_zat: number; memo: string; opid: string | null; txid: string | null; status: string; error: string | null; simulated: number; created_at: number; confirmed_at: number | null }
interface ReceiptRow { txid: string; vout: number; zat: number; confirmations: number; simulated: number }

const FINAL = ["cancelled", "expired", "released", "refunded"] as const;
/** Statuses where a payout row exists (or the deal is over): funded_zat is frozen. */
const PAYOUT_STATES = ["releasing", "released", "refunding", "refunded"] as const;
const EVENT_TYPES: ReadonlySet<string> = new Set<DealEventType>(["offered", "accepted", "payment_seen", "funded", "owner_checked", "delivered", "buyer_accepted", "auto_accepted", "disputed", "release_sent", "released", "refund_sent", "refunded", "expired", "cancelled"]);
const CHANNEL_RE = /^@[A-Za-z0-9_]{5,32}$/;
const LANGS = ["ru", "en", "kk"];
const simFlag = (ctx: Ctx, dealId: number) => (ctx.escrow?.simulated || fundingReceipts(ctx, dealId).some((r) => r.simulated) ? 1 : 0);
const memo = (id: number) => `Kepil ${id}`; // the buyer's deposit memo; deposits are matched by address, never by memo
/**
 * Payout memo: what the receiver reads ("Kepil 7 release") plus this install's tag, "Kepil 7 release #a1b2c3", unique in
 * a wallet kept across database resets. ASCII only, like the memos already checked on testnet, so the lookup by memoStr
 * does not depend on how zecd decodes other UTF-8.
 */
const payoutMemo = (ctx: Ctx, id: number, kind: "release" | "refund") => `Kepil ${id} ${kind} #${installTag(ctx.db)}`;
/** Recognises payout memos, the tagged ones and the older untagged ones ("Kepil 1 release"). */
const PAYOUT_MEMO_RE = /^Kepil (\d+) (release|refund|surplus)( #[0-9a-f]+)?$/;
const marks = (n: number) => Array(n).fill("?").join(",");

// ---------------------------------------------------------------- small helpers
function dealEvent(ctx: Ctx, dealId: number, type: DealEventType, data?: { note?: string; txid?: string }): void {
  logEvent(ctx, { type, dealId, data });
}

/** Status change with a re-check: true only if the deal was in one of the `from` statuses. */
function moveStatus(ctx: Ctx, id: number, from: readonly string[], to: DealStatus): boolean {
  return run(ctx.db, `UPDATE deals SET status = ?, updated_at = ? WHERE id = ? AND status IN (${marks(from.length)})`, to, ctx.clock.now(), id, ...from).changes === 1;
}

function requireEscrow(ctx: Ctx): NonNullable<Ctx["escrow"]> {
  if (!ctx.escrow) throw new AppError("unavailable", "Deals are switched off");
  return ctx.escrow;
}

function sameTgId(a: string | null | undefined, b: string | null | undefined): boolean {
  return a != null && b != null && a === b;
}

function validTgId(v: unknown): v is string {
  return typeof v === "string" && /^[0-9]{1,20}$/.test(v);
}

/** Who acts on a side: the bot passes the sender's Telegram id; the HTTP routes pass nothing (a bare page token). */
export interface DealActor { tgUserId?: string | null }

/**
 * G18: confirmations a deposit needs before it counts as funding. A sale of an asset (a channel, any kind but
 * "service") ends with the seller handing over something that cannot be taken back, so it waits for FUND_NOTIFY_CONFS
 * (default 3) before "funded, hand over"; a 1-block deposit can still be reorged away. A service deal starts at 1.
 * Fails closed: a new kind waits like a channel sale until someone decides otherwise.
 */
export function fundingConfs(ctx: Ctx, kind: string): number {
  return kind === "service" ? 1 : Math.max(1, ctx.cfg.FUND_NOTIFY_CONFS);
}

/** Demo mode with the in-memory wallet: bare tokens act for any side (the demo page has no Telegram). Never with real money. */
const bareTokensAct = (ctx: Ctx) => ctx.cfg.DEMO_MODE && !!ctx.escrow?.simulated;

/**
 * G16: a side bound to a Telegram account acts only through that account. A page token can leak (a forwarded link,
 * a screenshot, browser history), so on its own it acts only for a side no account holds, or in demo mode with the
 * in-memory wallet. Throws AppError("unauthorized"), which the HTTP layer answers with 401.
 */
function checkActor(ctx: Ctx, d: DealRow, role: DealRole, by: DealActor | undefined): void {
  const tg = by?.tgUserId ?? null;
  if (tg !== null && !validTgId(tg)) throw new AppError("invalid", "Bad Telegram account");
  const holder = role === "seller" ? d.seller_tg_id : d.buyer_tg_id;
  if (holder === null) return;
  if (tg === null) {
    if (bareTokensAct(ctx)) return;
    throw new AppError("unauthorized", "This side of the deal belongs to a Telegram account: use the bot");
  }
  if (tg !== holder) throw new AppError("unauthorized", "This side of the deal belongs to another Telegram account");
}

async function checkAddress(ctx: Ctx, address: unknown): Promise<string> {
  const escrow = requireEscrow(ctx);
  if (typeof address !== "string" || address.length < 20 || address.length > 500 || address !== address.trim()) throw new AppError("invalid", "That is not a valid shielded address");
  const prefix = ctx.cfg.NETWORK === "testnet" ? "utest1" : "u1";
  if (!address.startsWith(prefix)) throw new AppError("invalid", `Use a unified address (starts with ${prefix}). Sapling-only addresses can't receive from Kepil.`);
  let ok = false;
  try { ok = await escrow.validateAddress(address); } catch { ok = false; }
  if (!ok) throw new AppError("invalid", "That is not a valid shielded address");
  // F-DEAL-3: on the real wallet the address must hold an Orchard receiver (a UA can be Sapling or transparent only).
  // The in-memory wallet's addresses are random text, so the check is for the real one.
  if (!escrow.simulated) {
    const receivers = unifiedReceivers(address, ctx.cfg.NETWORK === "testnet" ? "utest" : "u");
    if (!receivers) throw new AppError("invalid", "That is not a valid unified address");
    if (!receivers.includes(UA_ORCHARD)) throw new AppError("invalid", `This unified address has no Orchard receiver. Use a wallet with Orchard, for example ${ctx.cfg.NETWORK === "testnet" ? "Zingo or Zkool" : "Zodl or Zingo"}.`);
  }
  return address;
}

// ---------------------------------------------------------------- unified addresses (ZIP-316)
// Bech32m, then F4Jumble⁻¹ (BLAKE2b with personalization, which node:crypto lacks), then the receiver list.
// Checked against node's blake2b512 and against real mainnet unified addresses (the 16-byte HRP padding must match).
const UA_ORCHARD = 3; // typecodes: 0 P2PKH, 1 P2SH, 2 Sapling, 3 Orchard
const M64 = (1n << 64n) - 1n;
const B2_IV = [0x6a09e667f3bcc908n, 0xbb67ae8584caa73bn, 0x3c6ef372fe94f82bn, 0xa54ff53a5f1d36f1n, 0x510e527fade682d1n, 0x9b05688c2b3e6c1fn, 0x1f83d9abfb41bd6bn, 0x5be0cd19137e2179n];
const B2_SIGMA = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
  [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4], [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8],
  [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13], [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
  [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11], [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10],
  [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5], [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0],
];
const u64le = (b: Uint8Array, o: number) => { let x = 0n; for (let i = 7; i >= 0; i--) x = (x << 8n) | BigInt(b[o + i] ?? 0); return x; };
const rotr64 = (x: bigint, n: bigint) => ((x >> n) | (x << (64n - n))) & M64;

function b2Compress(h: bigint[], block: Uint8Array, t: bigint, last: boolean): void {
  const m = Array.from({ length: 16 }, (_, i) => u64le(block, i * 8));
  const v = [...h, ...B2_IV];
  v[12] = v[12]! ^ (t & M64); v[13] = v[13]! ^ (t >> 64n);
  if (last) v[14] = v[14]! ^ M64;
  const g = (a: number, b: number, c: number, d: number, x: bigint, y: bigint) => {
    v[a] = (v[a]! + v[b]! + x) & M64; v[d] = rotr64(v[d]! ^ v[a]!, 32n);
    v[c] = (v[c]! + v[d]!) & M64; v[b] = rotr64(v[b]! ^ v[c]!, 24n);
    v[a] = (v[a]! + v[b]! + y) & M64; v[d] = rotr64(v[d]! ^ v[a]!, 16n);
    v[c] = (v[c]! + v[d]!) & M64; v[b] = rotr64(v[b]! ^ v[c]!, 63n);
  };
  for (let r = 0; r < 12; r++) {
    const s = B2_SIGMA[r % 10]!;
    g(0, 4, 8, 12, m[s[0]!]!, m[s[1]!]!); g(1, 5, 9, 13, m[s[2]!]!, m[s[3]!]!); g(2, 6, 10, 14, m[s[4]!]!, m[s[5]!]!); g(3, 7, 11, 15, m[s[6]!]!, m[s[7]!]!);
    g(0, 5, 10, 15, m[s[8]!]!, m[s[9]!]!); g(1, 6, 11, 12, m[s[10]!]!, m[s[11]!]!); g(2, 7, 8, 13, m[s[12]!]!, m[s[13]!]!); g(3, 4, 9, 14, m[s[14]!]!, m[s[15]!]!);
  }
  for (let i = 0; i < 8; i++) h[i] = h[i]! ^ v[i]! ^ v[i + 8]!;
}

/** BLAKE2b (RFC 7693), unkeyed, `outLen` bytes, 16-byte personalization. */
function blake2b(msg: Uint8Array, outLen: number, personal: Uint8Array): Uint8Array {
  const h = B2_IV.slice();
  h[0] = h[0]! ^ 0x01010000n ^ BigInt(outLen);
  h[6] = h[6]! ^ u64le(personal, 0); h[7] = h[7]! ^ u64le(personal, 8);
  let off = 0;
  for (; msg.length - off > 128; off += 128) b2Compress(h, msg.subarray(off, off + 128), BigInt(off + 128), false);
  const last = new Uint8Array(128); last.set(msg.subarray(off));
  b2Compress(h, last, BigInt(msg.length), true);
  return Uint8Array.from({ length: outLen }, (_, i) => Number((h[i >> 3]! >> BigInt(8 * (i & 7))) & 0xffn));
}

/** F4Jumble⁻¹ (ZIP-316): rounds H1, G1, H0, G0 over a copy of the input. */
function f4jumbleInv(m: Uint8Array): Uint8Array {
  const pers = (tag: string, a: number, b: number, c: number) => Uint8Array.from([...Buffer.from(tag, "ascii"), a, b, c]);
  const xorInto = (a: Uint8Array, b: Uint8Array) => { for (let i = 0; i < b.length; i++) a[i] = a[i]! ^ b[i]!; };
  const l = Math.min(64, Math.floor(m.length / 2));
  const left = Uint8Array.from(m.subarray(0, l)), right = Uint8Array.from(m.subarray(l));
  const hRound = (i: number) => xorInto(left, blake2b(right, left.length, pers("UA_F4Jumble_H", i, 0, 0)));
  const gRound = (i: number) => {
    for (let j = 0; j * 64 < right.length; j++) {
      xorInto(right.subarray(j * 64), blake2b(left, 64, pers("UA_F4Jumble_G", i, j & 0xff, j >> 8)).subarray(0, Math.min(64, right.length - j * 64)));
    }
  };
  hRound(1); gRound(1); hRound(0); gRound(0);
  return Uint8Array.from([...left, ...right]);
}

const BECH32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
function bech32Polymod(values: number[]): number {
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= GEN[i]!;
  }
  return chk;
}

/** Typecodes of the receivers in a unified address for this HRP ("u" mainnet, "utest" testnet); null when it does not decode. */
export function unifiedReceivers(address: string, hrp: string): number[] | null {
  if (address !== address.toLowerCase() || !address.startsWith(hrp + "1") || address.length > 1000) return null;
  const data: number[] = [];
  for (const c of address.slice(hrp.length + 1)) { const v = BECH32.indexOf(c); if (v < 0) return null; data.push(v); }
  const hrpExpanded = [...[...hrp].map((c) => c.charCodeAt(0) >> 5), 0, ...[...hrp].map((c) => c.charCodeAt(0) & 31)];
  if (data.length < 6 || bech32Polymod([...hrpExpanded, ...data]) !== 0x2bc830a3) return null; // Bech32m constant
  const bytes: number[] = [];
  let acc = 0, bits = 0;
  for (const v of data.slice(0, -6)) {
    acc = (acc << 5) | v; bits += 5;
    if (bits >= 8) { bits -= 8; bytes.push((acc >>> bits) & 0xff); }
    acc &= (1 << bits) - 1;
  }
  if (bits >= 5 || acc !== 0 || bytes.length < 48) return null;
  const raw = f4jumbleInv(Uint8Array.from(bytes));
  const end = raw.length - 16;
  const pad = new Uint8Array(16); pad.set(Buffer.from(hrp, "ascii"));
  if (!raw.subarray(end).every((b, i) => b === pad[i])) return null;
  let p = 0;
  const compactSize = (): number | null => {
    if (p >= end) return null;
    const b = raw[p++]!;
    if (b < 0xfd) return b;
    if (b === 0xff) return null; // 8-byte sizes never fit in an address
    const n = b === 0xfd ? 2 : 4;
    if (p + n > end) return null;
    let x = 0;
    for (let i = n - 1; i >= 0; i--) x = x * 256 + raw[p + i]!;
    p += n;
    return x < (n === 2 ? 0xfd : 0x10000) ? null : x; // canonical encoding only
  };
  const out: number[] = [];
  while (p < end) {
    const type = compactSize(), len = compactSize();
    if (type === null || len === null || p + len > end) return null;
    out.push(type);
    p += len;
  }
  return out;
}

/** Channel checks shared by creation and acceptance. Returns the chat facts for the snapshot. */
async function checkChannel(ctx: Ctx, chatRef: string, sellerTg: string | null, buyerTg: string | null): Promise<{ chatId: string; asset: DealAssetDTO }> {
  const info = await ctx.tg.getChatInfo(chatRef);
  if (!info) throw new AppError("invalid", "Add the bot as an admin of the channel first");
  const own = await ctx.tg.getChatOwner(info.id);
  if (!own.botIsAdmin) throw new AppError("invalid", "Add the bot as an admin of the channel first");
  if (sellerTg !== null && own.ownerId !== sellerTg) throw new AppError("invalid", "The seller is not the owner of this channel");
  if (buyerTg !== null && own.ownerId === buyerTg) throw new AppError("invalid", "The buyer already owns this channel");
  return { chatId: info.id, asset: { ref: chatRef, title: info.title, members: info.members, ownerIsSeller: sellerTg !== null && own.ownerId === sellerTg, botIsAdmin: own.botIsAdmin } };
}

function validateTerms(ctx: Ctx, t: DealTerms): DealTerms {
  const bad = (m: string) => new AppError("invalid", m);
  if (!t || typeof t !== "object") throw bad("Missing terms");
  if (t.kind !== "tg_channel" && t.kind !== "service") throw bad("This kind of deal is not supported yet");
  const what = typeof t.what === "string" ? t.what.trim() : "";
  if (what.length < 1 || what.length > 200) throw bad("Describe the deal in 1 to 200 characters");
  if (!Number.isSafeInteger(t.priceZat) || t.priceZat <= 0) throw bad("The price must be greater than zero");
  if (t.priceZat > ctx.cfg.ESCROW_MAX_DEAL_ZAT) throw bad("The price is above the limit for one deal");
  if (!Number.isSafeInteger(t.deliverBy) || t.deliverBy <= ctx.clock.now()) throw bad("The deadline must be in the future");
  if (t.deliverBy > ctx.clock.now() + 14 * 86400) throw bad("The deadline is too far away (14 days at most)");
  if (!LANGS.includes(t.lang)) throw bad("Unknown language");
  if (t.kind === "tg_channel") {
    if (typeof t.assetRef !== "string" || !CHANNEL_RE.test(t.assetRef)) throw bad("Give the channel as @username");
    if (t.acceptance !== "bot_owner_check") throw bad("A channel sale is confirmed by the ownership check");
  } else {
    if (t.assetRef !== null && t.assetRef !== undefined) throw bad("A service deal has no channel");
    if (t.acceptance !== "buyer_confirms") throw bad("A service is confirmed by the buyer");
  }
  const fee = dealFeeZat(t.priceZat, ctx.cfg.ESCROW_FEE_BPS, ctx.cfg.ESCROW_MIN_FEE_ZAT);
  if (t.priceZat - fee < 1) throw bad("The price is too small");
  return { kind: t.kind, assetRef: t.kind === "tg_channel" ? t.assetRef : null, what, priceZat: t.priceZat, deliverBy: t.deliverBy, acceptance: t.acceptance, lang: t.lang };
}

// ---------------------------------------------------------------- create, read
/**
 * Creates a deal in "offered". The creator's side is accepted at once when `address` is given.
 * Checks caps (ESCROW_MAX_DEAL_ZAT, ESCROW_MAX_OPEN_ZAT), computes the fee, takes the next escrow
 * index, and for tg_channel runs the pre-check (bot is admin, owner == seller when the seller is known).
 * The creator is shown only their own token and `inviteCode` (the share link). The other side's token is for
 * that side alone: it is handed out by claimInvite once a Telegram account has taken the side.
 */
export async function createDeal(ctx: Ctx, p: { role: DealRole; tgUserId: string | null; terms: DealTerms; address?: string }): Promise<{ dealId: number; sellerToken: string; buyerToken: string; inviteCode: string }> {
  const escrow = requireEscrow(ctx);
  if (p.role !== "buyer" && p.role !== "seller") throw new AppError("invalid", "Unknown role");
  if (p.tgUserId != null && !validTgId(p.tgUserId)) throw new AppError("invalid", "Bad Telegram account");
  const tgId = p.tgUserId ?? null;
  const terms = validateTerms(ctx, p.terms);
  const address = p.address === undefined ? null : await checkAddress(ctx, p.address);
  const sellerTg = p.role === "seller" ? tgId : null;
  const buyerTg = p.role === "buyer" ? tgId : null;

  let chatId: string | null = null;
  let snapshot: DealAssetDTO | null = null;
  if (terms.kind === "tg_channel") {
    if (p.role === "buyer" && buyerTg === null) throw new AppError("invalid", "Open the deal in Telegram to continue");
    const c = await checkChannel(ctx, terms.assetRef!, sellerTg, buyerTg);
    chatId = c.chatId; snapshot = c.asset;
  }

  const fee = dealFeeZat(terms.priceZat, ctx.cfg.ESCROW_FEE_BPS, ctx.cfg.ESCROW_MIN_FEE_ZAT);
  let tiynInfo: number | null = null;
  try {
    const [z, u] = await Promise.all([ctx.rates.liveZecUsd(), ctx.rates.liveUsdKzt()]);
    tiynInfo = zatToTiyn(terms.priceZat, z.micros, u.micros);
  } catch { tiynInfo = null; }

  const now = ctx.clock.now();
  const sellerToken = newToken(), buyerToken = newToken(), inviteCode = newToken();
  for (let attempt = 0; attempt < 3; attempt++) {
    const idx = await nextIndex(ctx);
    const addr = await escrow.addressAt(idx);
    try {
      const id = tx(ctx.db, () => {
        if (one(ctx.db, "SELECT 1 AS x FROM deals WHERE addr_index = ?", idx)) throw new Error("UNIQUE clash");
        const sellerSide = p.role === "seller" && address !== null;
        const buyerSide = p.role === "buyer" && address !== null;
        const r = run(ctx.db,
          `INSERT INTO deals(seller_token, buyer_token, invite_code, kind, terms_json, asset_ref, asset_chat_id, asset_snapshot, price_zat, fee_zat, price_tiyn_info, created_by,
             seller_tg_id, buyer_tg_id, seller_accepted, buyer_accepted, seller_payout_ua, buyer_refund_ua, addr_index, address, status, funded_zat, deliver_by, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'offered',0,?,?,?)`,
          sellerToken, buyerToken, inviteCode, terms.kind, JSON.stringify(terms), terms.assetRef, chatId, snapshot ? JSON.stringify(snapshot) : null,
          terms.priceZat, fee, tiynInfo, p.role, sellerTg, buyerTg, sellerSide ? 1 : 0, buyerSide ? 1 : 0,
          sellerSide ? address : null, buyerSide ? address : null, idx, addr, terms.deliverBy, now, now);
        dealEvent(ctx, r.lastId, "offered");
        return r.lastId;
      });
      return { dealId: id, sellerToken, buyerToken, inviteCode };
    } catch (e) {
      if (e instanceof AppError) throw e;
      if (attempt === 2 || !/UNIQUE/i.test(String((e as Error).message))) throw e;
    }
  }
  throw new AppError("unavailable", "Try again");
}

async function nextIndex(ctx: Ctx): Promise<number> {
  // A database with no cursor yet reads the escrow wallet's full history first, so deposits made to an earlier
  // database's deals are stored with no owner and lift the floor, instead of funding a new deal at the same index.
  if (kvGet(ctx.db, "cursor:escrow") === null) await pollWallet(ctx, "escrow");
  return nextAddressIndex(ctx.db, "escrow", ctx.cfg.ADDRESS_INDEX_OFFSET);
}

export function dealByToken(ctx: Ctx, token: string): { deal: DealRow; role: DealRole } | null {
  if (typeof token !== "string" || token.length < 16 || token.length > 64) return null;
  const d = one<DealRow>(ctx.db, "SELECT * FROM deals WHERE seller_token = ? OR buyer_token = ?", token, token);
  if (!d) return null;
  return { deal: d, role: d.seller_token === token ? "seller" : "buyer" };
}
export function dealById(ctx: Ctx, id: number): DealRow | null {
  return one<DealRow>(ctx.db, "SELECT * FROM deals WHERE id = ?", id) ?? null;
}

const zecAmount = (zat: number) => ({ zat: String(zat), zec: zatToZec(zat) });

function buildDTO(ctx: Ctx, d: DealRow, role: DealRole): DealDTO {
  const terms = JSON.parse(d.terms_json) as DealTerms;
  const payout = one<PayoutRow>(ctx.db, "SELECT * FROM deal_payouts WHERE deal_id = ?", d.id);
  const events = all<{ ts: number; type: string; data: string | null }>(ctx.db, "SELECT ts, type, data FROM events WHERE deal_id = ? ORDER BY id", d.id);
  const timeline: DealEventDTO[] = [];
  for (const e of events) {
    if (!EVENT_TYPES.has(e.type)) continue;
    const data = e.data ? (JSON.parse(e.data) as { note?: string; txid?: string }) : {};
    const ev: DealEventDTO = { at: iso(e.ts), type: e.type as DealEventType };
    if (data.note) ev.note = data.note;
    if (data.txid) ev.txid = data.txid;
    timeline.push(ev);
  }
  let spendableInBlocks: number | null = null;
  if (d.funded_zat > 0 && (!payout || payout.status === "pending" || payout.status === "sending") && !["offered", "awaiting_payment", "cancelled", "expired", "released", "refunded"].includes(d.status)) {
    const confs = fundingReceipts(ctx, d.id).map((r) => r.confirmations);
    if (confs.length) spendableInBlocks = Math.max(0, ctx.cfg.ESCROW_SPEND_CONFS - Math.min(...confs));
  }
  // Money on chain counts here at 1 confirmation even while a channel sale waits for FUND_NOTIFY_CONFS: the buyer is
  // never asked to pay the same price twice.
  const onChain = Math.max(d.funded_zat, fundingReceipts(ctx, d.id).reduce((s, r) => s + r.zat, 0));
  const remaining = Math.max(0, d.price_zat - onChain);
  return {
    id: d.id, role, status: d.status as DealStatus,
    testnet: ctx.cfg.NETWORK === "testnet", demo: ctx.cfg.DEMO_MODE,
    terms: { kind: terms.kind, assetRef: terms.assetRef, what: terms.what, deliverBy: iso(d.deliver_by ?? terms.deliverBy), acceptance: terms.acceptance, lang: terms.lang },
    asset: d.asset_snapshot ? (JSON.parse(d.asset_snapshot) as DealAssetDTO) : null,
    price: { ...zecAmount(d.price_zat), kztInfo: d.price_tiyn_info === null ? "" : tiynToKzt(d.price_tiyn_info) },
    fee: zecAmount(d.fee_zat),
    sellerGets: zecAmount(d.price_zat - d.fee_zat),
    payTo: role === "buyer" && d.status === "awaiting_payment" && remaining > 0 ? { address: d.address, uri: zip321({ address: d.address, zat: remaining, memo: memo(d.id) }), memo: memo(d.id) } : null,
    funded: zecAmount(d.funded_zat),
    payBy: iso(d.pay_by), acceptBy: iso(d.accept_by),
    myAddress: role === "seller" ? d.seller_payout_ua : d.buyer_refund_ua,
    payout: payout ? { kind: payout.kind as "release" | "refund", status: (payout.status === "sending" ? "pending" : payout.status) as "pending" | "sent" | "confirmed" | "failed", zec: zatToZec(payout.zat), txid: payout.txid } : null,
    timeline, spendableInBlocks,
  };
}

export async function getDealDTO(ctx: Ctx, token: string): Promise<DealDTO | null> {
  const f = dealByToken(ctx, token);
  return f ? buildDTO(ctx, f.deal, f.role) : null;
}

/** Deals where this Telegram user is a side (for /deals in the bot). */
export function dealsForTelegramUser(ctx: Ctx, tgUserId: string): { deal: DealRow; role: DealRole; token: string }[] {
  const rows = all<DealRow>(ctx.db, "SELECT * FROM deals WHERE seller_tg_id = ? OR buyer_tg_id = ? ORDER BY id DESC", tgUserId, tgUserId);
  return rows.map((deal) => deal.seller_tg_id === tgUserId
    ? { deal, role: "seller" as const, token: deal.seller_token }
    : { deal, role: "buyer" as const, token: deal.buyer_token });
}

export type InviteClaim =
  | { status: "claimed" | "already_yours"; dealId: number; role: DealRole; token: string }
  | { status: "own_deal" | "used" | "closed"; dealId: number };

/**
 * The other side opens the share link. The single-use invite code binds this Telegram account to the side that did
 * not create the deal; only then is that side's own token returned, for the caller to send to this account alone.
 * Refused for the creator's own account, for any second account, for a side accepted without Telegram (legacy rows),
 * and once the offer is closed. The account that holds the side gets its token again. Null for an unknown code.
 */
export function claimInvite(ctx: Ctx, code: string, tgUserId: string): InviteClaim | null {
  if (typeof code !== "string" || code.length < 16 || code.length > 64) return null;
  if (!validTgId(tgUserId)) throw new AppError("invalid", "Bad Telegram account");
  return tx(ctx.db, (): InviteClaim | null => {
    const d = one<DealRow>(ctx.db, "SELECT * FROM deals WHERE invite_code = ?", code);
    if (!d) return null;
    const role: DealRole = d.created_by === "buyer" ? "seller" : "buyer";
    const token = role === "seller" ? d.seller_token : d.buyer_token;
    const holder = role === "seller" ? d.seller_tg_id : d.buyer_tg_id;
    const creator = role === "seller" ? d.buyer_tg_id : d.seller_tg_id;
    if (sameTgId(creator, tgUserId)) return { status: "own_deal", dealId: d.id };
    if (holder !== null) return holder === tgUserId ? { status: "already_yours", dealId: d.id, role, token } : { status: "used", dealId: d.id };
    if ((role === "seller" ? d.seller_accepted : d.buyer_accepted) === 1) return { status: "used", dealId: d.id };
    if (d.status !== "offered" || (d.deliver_by ?? 0) <= ctx.clock.now()) return { status: "closed", dealId: d.id };
    const col = role === "seller" ? "seller_tg_id" : "buyer_tg_id";
    const r = run(ctx.db, `UPDATE deals SET ${col} = ?, updated_at = ? WHERE id = ? AND ${col} IS NULL AND status = 'offered'`, tgUserId, ctx.clock.now(), d.id);
    if (r.changes !== 1) return { status: "used", dealId: d.id };
    logEvent(ctx, { type: "invite_claimed", dealId: d.id });
    return { status: "claimed", dealId: d.id, role, token };
  });
}

// ---------------------------------------------------------------- accept, decline, service flow
/** Accept the terms with the payout (seller) or refund (buyer) address. When both sides have accepted: awaiting_payment, pay_by = now + ESCROW_PAY_WINDOW_SEC. */
export async function acceptDeal(ctx: Ctx, token: string, p: { address: string; tgUserId?: string | null }): Promise<DealDTO> {
  const found = dealByToken(ctx, token);
  if (!found) throw new AppError("not_found", "Deal not found");
  const { role } = found;
  const tgId = p.tgUserId ?? null;
  if (tgId !== null && !validTgId(tgId)) throw new AppError("invalid", "Bad Telegram account");
  const address = await checkAddress(ctx, p.address);

  const pre = dealById(ctx, found.deal.id)!;
  precheckAccept(ctx, pre, role, tgId);
  const sellerTg = role === "seller" ? (tgId ?? pre.seller_tg_id) : pre.seller_tg_id;
  const buyerTg = role === "buyer" ? (tgId ?? pre.buyer_tg_id) : pre.buyer_tg_id;
  const other = role === "seller" ? pre.buyer_accepted : pre.seller_accepted;
  let chatCheck: Awaited<ReturnType<typeof checkChannel>> | null = null;
  if (pre.kind === "tg_channel") {
    if (buyerTg === null && role === "buyer") throw new AppError("invalid", "Open the deal in Telegram to accept it");
    if (other) chatCheck = await checkChannel(ctx, pre.asset_chat_id!, sellerTg, buyerTg);
  }

  tx(ctx.db, () => {
    const d = dealById(ctx, pre.id)!;
    precheckAccept(ctx, d, role, tgId);
    const col = role === "seller" ? "seller" : "buyer";
    const addrCol = role === "seller" ? "seller_payout_ua" : "buyer_refund_ua";
    const idCol = role === "seller" ? "seller_tg_id" : "buyer_tg_id";
    const r = run(ctx.db, `UPDATE deals SET ${addrCol} = ?, ${col}_accepted = 1, ${idCol} = COALESCE(${idCol}, ?), updated_at = ? WHERE id = ? AND status = 'offered' AND ${col}_accepted = 0`,
      address, tgId, ctx.clock.now(), d.id);
    if (r.changes !== 1) throw new AppError("conflict", "Already accepted");
    const both = role === "seller" ? d.buyer_accepted === 1 : d.seller_accepted === 1;
    if (!both) return;
    if (d.kind === "tg_channel" && !chatCheck) throw new AppError("conflict", "Try again");
    const now = ctx.clock.now();
    // The open cap counts deals past "offered" and is checked when a deal goes live.
    const open = one<{ s: number | null }>(ctx.db, `SELECT SUM(price_zat) AS s FROM deals WHERE status != 'offered' AND status NOT IN (${marks(FINAL.length)})`, ...FINAL)?.s ?? 0;
    if (open + d.price_zat > ctx.cfg.ESCROW_MAX_OPEN_ZAT) throw new AppError("conflict", "Kepil is at its limit right now, try later");
    if (run(ctx.db, "UPDATE deals SET status = 'awaiting_payment', pay_by = ?, updated_at = ? WHERE id = ? AND status = 'offered'", now + ctx.cfg.ESCROW_PAY_WINDOW_SEC, now, d.id).changes !== 1) throw new AppError("conflict", "Try again");
    dealEvent(ctx, d.id, "accepted");
    enqueue(ctx, { kind: "deal_accepted", dealId: d.id });
  });
  return buildDTO(ctx, dealById(ctx, pre.id)!, role);
}

function precheckAccept(ctx: Ctx, d: DealRow, role: DealRole, tgId: string | null): void {
  if (d.status !== "offered") throw new AppError("conflict", "This deal is no longer open");
  if ((d.deliver_by ?? 0) <= ctx.clock.now()) throw new AppError("conflict", "The deadline of this deal has passed");
  if ((role === "seller" ? d.seller_accepted : d.buyer_accepted) === 1) throw new AppError("conflict", "Already accepted");
  const mine = role === "seller" ? d.seller_tg_id : d.buyer_tg_id;
  const theirs = role === "seller" ? d.buyer_tg_id : d.seller_tg_id;
  // The side that did not create the deal is taken in Telegram through the invite (claimInvite) before it can accept,
  // so a token that leaked before that cannot accept for it over HTTP.
  if (role !== d.created_by && mine === null && tgId === null) throw new AppError("unauthorized", "Open the invite link in Telegram first");
  // G16: once an account holds the side, a bare token (a leaked page link) cannot accept for it.
  if (mine !== null && tgId === null && !bareTokensAct(ctx)) throw new AppError("unauthorized", "This side of the deal belongs to a Telegram account: use the bot");
  if (tgId !== null && mine !== null && mine !== tgId) throw new AppError("conflict", "This side already belongs to another account");
  if (sameTgId(tgId, theirs)) throw new AppError("conflict", "Both sides of a deal cannot be one account");
}

/** Either side, while the offer is open → cancelled. `by`: the acting Telegram account (checkActor). */
export function declineDeal(ctx: Ctx, token: string, by?: DealActor): void {
  const f = dealByToken(ctx, token);
  if (!f) throw new AppError("not_found", "Deal not found");
  checkActor(ctx, f.deal, f.role, by);
  tx(ctx.db, () => {
    if (!moveStatus(ctx, f.deal.id, ["offered"], "cancelled")) throw new AppError("conflict", "This deal is no longer open");
    dealEvent(ctx, f.deal.id, "cancelled");
    enqueue(ctx, { kind: "deal_cancelled", dealId: f.deal.id });
  });
}

/** The deal behind a side's token, for that side only, acted on by that side's account (checkActor). */
function roleDeal(ctx: Ctx, token: string, role: DealRole, by: DealActor | undefined): DealRow {
  const f = dealByToken(ctx, token);
  if (!f) throw new AppError("not_found", "Deal not found");
  if (f.role !== role) throw new AppError("invalid", `Only the ${role} can do this`);
  checkActor(ctx, f.deal, role, by);
  return f.deal;
}

/** Seller, service deals in in_progress → delivered; accept_by = now + ESCROW_ACCEPT_WINDOW_SEC. */
export function markDelivered(ctx: Ctx, token: string, note?: string, by?: DealActor): void {
  const d0 = roleDeal(ctx, token, "seller", by);
  const n = typeof note === "string" && note.trim() ? note.trim().slice(0, 200) : undefined;
  tx(ctx.db, () => {
    const now = ctx.clock.now();
    const r = run(ctx.db, "UPDATE deals SET status = 'delivered', delivered_at = ?, accept_by = ?, updated_at = ? WHERE id = ? AND status = 'in_progress'", now, now + ctx.cfg.ESCROW_ACCEPT_WINDOW_SEC, now, d0.id);
    if (r.changes !== 1) throw new AppError("conflict", "Nothing to mark as delivered");
    dealEvent(ctx, d0.id, "delivered", n ? { note: n } : undefined);
    enqueue(ctx, { kind: "deal_delivered", dealId: d0.id });
  });
}

/** Buyer, delivered → verified ("buyer_accepted"). */
export function confirmReceived(ctx: Ctx, token: string, by?: DealActor): void {
  const d0 = roleDeal(ctx, token, "buyer", by);
  tx(ctx.db, () => {
    if (!moveStatus(ctx, d0.id, ["delivered"], "verified")) throw new AppError("conflict", "Nothing to confirm");
    dealEvent(ctx, d0.id, "buyer_accepted");
  });
}

/** Buyer, delivered (service deals) → disputed (P1 resolution by the operator). */
export function openDispute(ctx: Ctx, token: string, text?: string, by?: DealActor): void {
  const d0 = roleDeal(ctx, token, "buyer", by);
  const t = typeof text === "string" ? text.trim().slice(0, 1000) : "";
  tx(ctx.db, () => {
    const now = ctx.clock.now();
    const r = run(ctx.db, "UPDATE deals SET status = 'disputed', dispute_json = ?, updated_at = ? WHERE id = ? AND status = 'delivered'",
      JSON.stringify({ buyer: t, at: now }), now, d0.id);
    if (r.changes !== 1) throw new AppError("conflict", "A dispute cannot be opened now");
    dealEvent(ctx, d0.id, "disputed");
    enqueue(ctx, { kind: "deal_disputed", dealId: d0.id });
  });
}

/** Operator (ADMIN_TOKEN checked by the caller): disputed → release or refund; or send a failed payout again. */
export function resolveDispute(ctx: Ctx, dealId: number, action: "release" | "refund" | "retry_payout"): void {
  if (action !== "release" && action !== "refund" && action !== "retry_payout") throw new AppError("invalid", "Unknown action");
  tx(ctx.db, () => {
    const d = dealById(ctx, dealId);
    if (!d) throw new AppError("not_found", "Deal not found");
    if (action === "retry_payout") {
      const r = run(ctx.db, "UPDATE deal_payouts SET status = 'pending', opid = NULL, txid = NULL, error = NULL WHERE deal_id = ? AND status = 'failed'", d.id);
      if (r.changes !== 1) throw new AppError("conflict", "There is no failed payout to retry");
      kvSet(ctx.db, `payout:retry:${d.id}`, "0");
      kvSet(ctx.db, `payout:claim:${d.id}`, "0");
      kvSet(ctx.db, `payout:unknown:${d.id}`, "0");
      logEvent(ctx, { type: "payout_retry", dealId: d.id });
      return;
    }
    if (d.status !== "disputed") throw new AppError("conflict", "This deal is not disputed");
    if (action === "release") {
      if (d.funded_zat < d.price_zat) throw new AppError("conflict", "The deal is not fully funded");
      moveStatus(ctx, d.id, ["disputed"], "verified");
    } else if (!startRefund(ctx, d)) {
      throw new AppError("conflict", "No refund address or nothing to refund");
    }
    logEvent(ctx, { type: "dispute_resolved", dealId: d.id, data: { note: action } });
  });
}

// ---------------------------------------------------------------- funding
function fundingReceipts(ctx: Ctx, dealId: number): ReceiptRow[] {
  return all<ReceiptRow>(ctx.db, "SELECT txid, vout, zat, confirmations, simulated FROM receipts WHERE wallet = 'escrow' AND deal_id = ? AND confirmations >= 1", dealId);
}

/**
 * Starts a refund inside the caller's tx: payout row + status refunding (or refunded at once when the
 * amount does not cover the network fee). Returns false when it cannot be created (no refund address, nothing funded).
 */
function startRefund(ctx: Ctx, d: DealRow): boolean {
  const cur = dealById(ctx, d.id);
  if (!cur || !["awaiting_payment", "awaiting_transfer", "in_progress", "delivered", "disputed", "expired", "cancelled", "funded"].includes(cur.status)) return false;
  if (one(ctx.db, "SELECT 1 AS x FROM deal_payouts WHERE deal_id = ?", cur.id)) return false;
  if (!cur.buyer_refund_ua || cur.funded_zat <= 0) return false;
  const amount = cur.funded_zat - ctx.cfg.ESCROW_NETWORK_FEE_ZAT;
  const now = ctx.clock.now();
  if (amount <= 0) {
    if (!moveStatus(ctx, cur.id, [cur.status], "refunded")) return false;
    dealEvent(ctx, cur.id, "refunded", { note: "too small to send" });
    enqueue(ctx, { kind: "deal_refunded", dealId: cur.id, txid: "" });
    return true;
  }
  if (!moveStatus(ctx, cur.id, [cur.status], "refunding")) return false;
  run(ctx.db, "INSERT INTO deal_payouts(deal_id, kind, to_ua, zat, surplus_zat, memo, status, simulated, created_at) VALUES (?, 'refund', ?, ?, 0, ?, 'pending', ?, ?)",
    cur.id, cur.buyer_refund_ua, amount, payoutMemo(ctx, cur.id, "refund"), simFlag(ctx, cur.id), now);
  return true;
}

/** Escrow receipts → payment_seen, funded (→ awaiting_transfer | in_progress), and refunds for money that arrives after expiry/cancel. */
export async function settleDeals(ctx: Ctx): Promise<void> {
  const ids = all<{ id: number }>(ctx.db, `SELECT id FROM deals WHERE status NOT IN (${marks(PAYOUT_STATES.length)}) AND id IN (SELECT deal_id FROM receipts WHERE wallet = 'escrow' AND deal_id IS NOT NULL)`, ...PAYOUT_STATES);
  for (const { id } of ids) {
    tx(ctx.db, () => {
      const d = dealById(ctx, id);
      if (!d || (PAYOUT_STATES as readonly string[]).includes(d.status)) return;
      const recs = all<ReceiptRow>(ctx.db, "SELECT txid, vout, zat, confirmations, simulated FROM receipts WHERE wallet = 'escrow' AND deal_id = ? AND confirmations >= 0", id);
      if (d.status === "awaiting_payment" && recs.length > 0 && !one(ctx.db, "SELECT 1 AS x FROM events WHERE deal_id = ? AND type = 'payment_seen'", id)) {
        dealEvent(ctx, id, "payment_seen");
        enqueue(ctx, { kind: "deal_payment_seen", dealId: id });
      }
      const mined = recs.filter((r) => r.confirmations >= 1);
      for (const r of mined) run(ctx.db, "UPDATE receipts SET applied = 1 WHERE wallet = 'escrow' AND txid = ? AND vout = ?", r.txid, r.vout);
      // G18: a channel sale's deposits count from FUND_NOTIFY_CONFS confirmations, so "funded, hand over" waits for them.
      const need = fundingConfs(ctx, d.kind);
      const funded = recs.filter((r) => r.confirmations >= need).reduce((s, r) => s + r.zat, 0);
      const now = ctx.clock.now();
      if (funded !== d.funded_zat) run(ctx.db, "UPDATE deals SET funded_zat = ?, updated_at = ? WHERE id = ?", funded, now, id);
      const cur = dealById(ctx, id)!;
      if (cur.status === "awaiting_payment" && funded >= cur.price_zat) {
        const next: DealStatus = cur.kind === "service" ? "in_progress" : "awaiting_transfer";
        if (moveStatus(ctx, id, ["awaiting_payment"], next)) {
          dealEvent(ctx, id, "funded");
          enqueue(ctx, { kind: "deal_funded", dealId: id });
        }
      } else if ((cur.status === "expired" || cur.status === "cancelled") && funded > 0) {
        startRefund(ctx, cur);
      }
    });
  }

  // Money that arrives after a payout row exists is never sent again; the operator sees it.
  for (const { id } of all<{ id: number }>(ctx.db, `SELECT id FROM deals WHERE status IN (${marks(PAYOUT_STATES.length)}) AND id IN (SELECT deal_id FROM receipts WHERE wallet = 'escrow' AND deal_id IS NOT NULL)`, ...PAYOUT_STATES)) {
    tx(ctx.db, () => {
      const d = dealById(ctx, id)!;
      const sum = fundingReceipts(ctx, id).reduce((x, r) => x + r.zat, 0);
      const late = Math.max(0, sum - d.funded_zat);
      if (late > Number(kvGet(ctx.db, `late:${id}`) ?? 0)) {
        kvSet(ctx.db, `late:${id}`, String(late));
        logEvent(ctx, { type: "late_payment", dealId: id, data: { zat: late } });
      }
    });
  }
}

// ---------------------------------------------------------------- ownership check
function toDisputed(ctx: Ctx, id: number, note: string): void {
  tx(ctx.db, () => {
    const now = ctx.clock.now();
    const r = run(ctx.db, "UPDATE deals SET status = 'disputed', dispute_json = ?, updated_at = ? WHERE id = ? AND status = 'awaiting_transfer'", JSON.stringify({ system: note, at: now }), now, id);
    if (r.changes !== 1) return;
    dealEvent(ctx, id, "disputed", { note });
    enqueue(ctx, { kind: "deal_disputed", dealId: id });
  });
}

/** getChatAdministrators as user ids. Optional on the port: a port without it is "unknown", never "not an admin". */
type ChatAdminIds = { getChatAdminIds?(chatId: string): Promise<string[] | null> };

/**
 * G19: whether the seller has left the channel's admins. A former owner can stay an admin after the transfer and,
 * with full rights, empty or take back the channel. true: provably gone; false: still an admin; null: unknown (a port
 * without the method, Telegram refused or failed, or a list that does not hold the new owner, so it is not the real
 * admin list: an empty one included). Only true lets a channel sale be released.
 */
async function sellerLeftAdmins(ctx: Ctx, d: DealRow): Promise<boolean | null> {
  const tg = ctx.tg as TelegramPort & ChatAdminIds;
  if (typeof tg.getChatAdminIds !== "function" || !d.asset_chat_id || !d.seller_tg_id || !d.buyer_tg_id) return null;
  try {
    const ids = await tg.getChatAdminIds(d.asset_chat_id);
    if (!Array.isArray(ids)) return null;
    const list = ids.map(String);
    if (!list.includes(d.buyer_tg_id)) return null; // the owner we just saw must be listed, else "unknown"
    return !list.includes(d.seller_tg_id);
  } catch (e) {
    ctx.log.warn("admin list failed", { dealId: d.id, error: String((e as Error).message).slice(0, 200) });
    return null;
  }
}

/** An audit event logged once per deal (not in the deal's timeline). true when this call logged it. */
function eventOnce(ctx: Ctx, dealId: number, type: string): boolean {
  if (one(ctx.db, "SELECT 1 AS x FROM events WHERE deal_id = ? AND type = ?", dealId, type)) return false;
  logEvent(ctx, { type, dealId });
  return true;
}

/**
 * tg_channel deals in awaiting_transfer (deadlines never touch them; this decides):
 * owner == buyer, @username unchanged, bot still admin and the seller no longer an admin (G19) → verified;
 * owner == buyer but username changed/bot gone → disputed; owner == buyer but the seller is still an admin, or the
 * admin list is unknown → wait, and disputed at deliver_by;
 * past deliver_by: a fresh check, refund only when the seller still owns it and the bot is still admin, else disputed.
 */
export async function verifyDeals(ctx: Ctx): Promise<void> {
  const rows = all<DealRow>(ctx.db, "SELECT * FROM deals WHERE status = 'awaiting_transfer' AND kind = 'tg_channel'");
  for (const d of rows) {
    if (ctx.cfg.DEMO_MODE && kvGet(ctx.db, `demo:transfer:${d.id}`) === "1") {
      tx(ctx.db, () => {
        if (!moveStatus(ctx, d.id, ["awaiting_transfer"], "verified")) return;
        dealEvent(ctx, d.id, "owner_checked", { note: "simulated" });
        enqueue(ctx, { kind: "deal_owner_confirmed", dealId: d.id });
      });
      continue;
    }
    const pastDeadline = d.deliver_by !== null && d.deliver_by <= ctx.clock.now();
    let own: { ownerId: string | null; botIsAdmin: boolean } | null = null;
    let info: { username: string | null } | null = null;
    try {
      if (!d.asset_chat_id) throw new Error("no chat");
      own = await ctx.tg.getChatOwner(d.asset_chat_id);
      info = await ctx.tg.getChatInfo(d.asset_chat_id);
    } catch (e) {
      ctx.log.warn("owner check failed", { dealId: d.id, error: String((e as Error).message) });
    }
    const nameOk = info !== null && info.username !== null && `@${info.username}`.toLowerCase() === (d.asset_ref ?? "").toLowerCase();
    if (own && d.buyer_tg_id && own.ownerId === d.buyer_tg_id) {
      if (!own.botIsAdmin || !nameOk) {
        toDisputed(ctx, d.id, nameOk ? "bot removed" : "username changed");
        continue;
      }
      const left = await sellerLeftAdmins(ctx, d);
      if (left === true) {
        tx(ctx.db, () => {
          if (!moveStatus(ctx, d.id, ["awaiting_transfer"], "verified")) return;
          dealEvent(ctx, d.id, "owner_checked", { note: "new owner: buyer" });
          enqueue(ctx, { kind: "deal_owner_confirmed", dealId: d.id });
        });
      } else if (pastDeadline) {
        toDisputed(ctx, d.id, left === false ? "seller still an admin at the deadline" : "admin list unavailable at the deadline");
      } else {
        // The seller hears it once: Telegram keeps the former owner as an admin unless someone removes them.
        tx(ctx.db, () => {
          if (eventOnce(ctx, d.id, left === false ? "owner_moved_seller_admin" : "owner_moved_admins_unknown") && left === false) {
            enqueue(ctx, { kind: "deal_seller_still_admin", dealId: d.id });
          }
        });
      }
    } else if (pastDeadline) {
      if (own && own.botIsAdmin && d.seller_tg_id && own.ownerId === d.seller_tg_id && info !== null) {
        tx(ctx.db, () => { startRefund(ctx, dealById(ctx, d.id)!); });
      } else {
        toDisputed(ctx, d.id, "ownership unclear at the deadline");
      }
    }
  }
}

// ---------------------------------------------------------------- deadlines
/** Pay window → expired; deliver_by passed → refund; accept window passed → verified ("auto_accepted"). */
export function dealDeadlines(ctx: Ctx): void {
  const now = ctx.clock.now();
  tx(ctx.db, () => {
    for (const d of all<DealRow>(ctx.db, "SELECT * FROM deals WHERE status = 'offered' AND deliver_by <= ?", now)) {
      if (moveStatus(ctx, d.id, ["offered"], "cancelled")) {
        dealEvent(ctx, d.id, "cancelled", { note: "deadline passed" });
        enqueue(ctx, { kind: "deal_cancelled", dealId: d.id });
      }
    }
    for (const d of all<DealRow>(ctx.db, "SELECT * FROM deals WHERE status = 'awaiting_payment' AND pay_by IS NOT NULL AND pay_by <= ?", now)) {
      // Money still in the mempool, or a channel sale's deposit short of FUND_NOTIFY_CONFS: wait (up to 2 h) so a payment
      // sent in time is not lost to the clock.
      const unconfirmed = one(ctx.db, "SELECT 1 AS x FROM receipts WHERE wallet = 'escrow' AND deal_id = ? AND confirmations >= 0 AND confirmations < ?", d.id, fundingConfs(ctx, d.kind));
      if (unconfirmed && now < d.pay_by! + 7200) continue;
      if (d.funded_zat > 0) {
        startRefund(ctx, d);
      } else if (moveStatus(ctx, d.id, ["awaiting_payment"], "expired")) {
        dealEvent(ctx, d.id, "expired");
        enqueue(ctx, { kind: "deal_expired", dealId: d.id });
      }
    }
    for (const d of all<DealRow>(ctx.db, "SELECT * FROM deals WHERE (status = 'in_progress' OR (status = 'awaiting_transfer' AND kind != 'tg_channel')) AND deliver_by IS NOT NULL AND deliver_by <= ?", now)) {
      startRefund(ctx, d);
    }
    for (const d of all<DealRow>(ctx.db, "SELECT * FROM deals WHERE status = 'delivered' AND accept_by IS NOT NULL AND accept_by <= ?", now)) {
      if (moveStatus(ctx, d.id, ["delivered"], "verified")) dealEvent(ctx, d.id, "auto_accepted");
    }
  });
}

// ---------------------------------------------------------------- payouts
const RETRY_DELAY_SEC = 120;
const UNKNOWN_AFTER_SEC = 600;

/**
 * Payouts (deals.md §7 rule 5): verified deals get a release row; pending rows are sent once
 * (solvency check first, opid stored at once), opids are resolved to txids, confirmations tracked;
 * at ≥ 1 confirmation the deal becomes released/refunded and both sides are told.
 */
export async function runPayouts(ctx: Ctx): Promise<void> {
  const escrow = ctx.escrow;
  if (!escrow) return;

  // (a) release rows for verified deals (refund rows are made where the refund is decided; this also catches stragglers)
  for (const d of all<DealRow>(ctx.db, "SELECT * FROM deals WHERE status = 'verified' AND id NOT IN (SELECT deal_id FROM deal_payouts)")) {
    tx(ctx.db, () => {
      const cur = dealById(ctx, d.id);
      if (!cur || cur.status !== "verified" || one(ctx.db, "SELECT 1 AS x FROM deal_payouts WHERE deal_id = ?", cur.id)) return;
      if (!cur.seller_payout_ua || cur.funded_zat < cur.price_zat) {
        ctx.log.error("verified deal cannot be released", { dealId: cur.id });
        return;
      }
      const surplus = cur.funded_zat - cur.price_zat;
      if (!moveStatus(ctx, cur.id, ["verified"], "releasing")) return;
      run(ctx.db, "INSERT INTO deal_payouts(deal_id, kind, to_ua, zat, surplus_to_ua, surplus_zat, memo, status, simulated, created_at) VALUES (?, 'release', ?, ?, ?, ?, ?, 'pending', ?, ?)",
        cur.id, cur.seller_payout_ua, cur.price_zat - cur.fee_zat, surplus > 0 ? cur.buyer_refund_ua : null, surplus > 0 ? surplus : 0, payoutMemo(ctx, cur.id, "release"),
        simFlag(ctx, cur.id), ctx.clock.now());
    });
  }
  for (const d of all<DealRow>(ctx.db, "SELECT * FROM deals WHERE status = 'refunding' AND id NOT IN (SELECT deal_id FROM deal_payouts)")) {
    tx(ctx.db, () => {
      const cur = dealById(ctx, d.id);
      if (!cur || cur.status !== "refunding" || one(ctx.db, "SELECT 1 AS x FROM deal_payouts WHERE deal_id = ?", cur.id)) return;
      const amount = cur.funded_zat - ctx.cfg.ESCROW_NETWORK_FEE_ZAT;
      if (!cur.buyer_refund_ua || amount <= 0) { ctx.log.error("refunding deal has nothing to send", { dealId: cur.id }); return; }
      run(ctx.db, "INSERT INTO deal_payouts(deal_id, kind, to_ua, zat, surplus_zat, memo, status, simulated, created_at) VALUES (?, 'refund', ?, ?, 0, ?, 'pending', ?, ?)",
        cur.id, cur.buyer_refund_ua, amount, payoutMemo(ctx, cur.id, "refund"), simFlag(ctx, cur.id), ctx.clock.now());
    });
  }

  // (b) rows claimed ("sending") by a run that died before storing an opid: never resend, only look for the tx
  const now0 = ctx.clock.now();
  for (const r of all<PayoutRow>(ctx.db, "SELECT * FROM deal_payouts WHERE status = 'sending' AND opid IS NULL AND txid IS NULL")) {
    try {
      const found = await findPayoutTx(escrow, r);
      if (found) { takeFound(ctx, r, found); continue; }
      const claimed = Number(kvGet(ctx.db, `payout:claim:${r.deal_id}`) ?? 0);
      if (claimed === 0) { kvSet(ctx.db, `payout:claim:${r.deal_id}`, String(now0)); continue; }
      if (now0 - claimed >= UNKNOWN_AFTER_SEC) failUnknown(ctx, r.deal_id);
    } catch (e) {
      ctx.log.error("recovering a sending payout failed", { dealId: r.deal_id, error: String((e as Error).message) });
    }
  }

  // (b2) send pending rows that have no opid yet
  let spentThisRun = 0;
  let spendable: number | null = null;
  const unsent = all<PayoutRow>(ctx.db, "SELECT * FROM deal_payouts WHERE status = 'pending' AND opid IS NULL AND txid IS NULL ORDER BY created_at, deal_id");
  for (const r of unsent) {
    try {
      if (Number(kvGet(ctx.db, `payout:retry:${r.deal_id}`) ?? 0) > ctx.clock.now()) continue;
      // Crash safety: the wallet may already hold the transaction.
      const already = await findPayoutTx(escrow, r);
      if (already) { takeFound(ctx, r, already); continue; }
      const confs = fundingReceipts(ctx, r.deal_id).map((x) => x.confirmations);
      if (confs.length === 0 || Math.min(...confs) < ctx.cfg.ESCROW_SPEND_CONFS) continue;
      const total = r.zat + r.surplus_zat;
      if (spendable === null) spendable = await escrow.spendableZat();
      if (spendable - spentThisRun < total) { ctx.log.warn("escrow wallet cannot cover payout yet", { dealId: r.deal_id }); continue; }
      // Claim before sending: exactly one caller can move pending → sending.
      const claimed = tx(ctx.db, () => {
        const c = run(ctx.db, "UPDATE deal_payouts SET status = 'sending' WHERE deal_id = ? AND status = 'pending' AND opid IS NULL AND txid IS NULL", r.deal_id).changes === 1;
        if (c) kvSet(ctx.db, `payout:claim:${r.deal_id}`, String(ctx.clock.now()));
        return c;
      });
      if (!claimed) continue;
      const again = await findPayoutTx(escrow, r);
      if (again) { takeFound(ctx, r, again); continue; }
      const outputs = [{ address: r.to_ua, zat: r.zat, memo: r.memo }];
      if (r.surplus_zat > 0 && r.surplus_to_ua) outputs.push({ address: r.surplus_to_ua, zat: r.surplus_zat, memo: r.memo.replace(" release", " surplus") });
      let opid: string;
      try {
        opid = (await escrow.sendMany(outputs)).opid;
      } catch (e) {
        const msg = String((e as Error).message);
        const rejected = /^zecd z_sendmany (-?\d+:|unreachable)/.test(msg) || (escrow.simulated && !/^zecd /.test(msg));
        if (rejected) {
          // Definitely not sent: release the claim and try again later.
          run(ctx.db, "UPDATE deal_payouts SET status = 'pending', error = ? WHERE deal_id = ? AND status = 'sending' AND opid IS NULL", msg.slice(0, 200), r.deal_id);
          kvSet(ctx.db, `payout:retry:${r.deal_id}`, String(ctx.clock.now() + RETRY_DELAY_SEC));
          ctx.log.warn("sendMany rejected", { dealId: r.deal_id });
        } else {
          failUnknown(ctx, r.deal_id);
        }
        continue;
      }
      spentThisRun += total;
      run(ctx.db, "UPDATE deal_payouts SET opid = ?, error = NULL WHERE deal_id = ? AND status = 'sending' AND opid IS NULL", opid, r.deal_id);
    } catch (e) {
      ctx.log.error("payout step failed", { dealId: r.deal_id, error: String((e as Error).message) });
    }
  }

  // (c) opid → txid
  for (const r of all<PayoutRow>(ctx.db, "SELECT * FROM deal_payouts WHERE status IN ('pending','sending') AND opid IS NOT NULL AND txid IS NULL")) {
    try {
      const res = await escrow.operationResult(r.opid!);
      if (res.status === "success" && res.txid) {
        markSent(ctx, r, res.txid);
      } else if (res.status === "failed" && /^unknown (operation|opid)/.test(res.error ?? "")) {
        // zecd forgot the operation (restart): the tx may still exist.
        const found = await findPayoutTx(escrow, r);
        if (found) { takeFound(ctx, r, found); continue; }
        const first = Number(kvGet(ctx.db, `payout:unknown:${r.deal_id}`) ?? 0);
        if (first === 0) kvSet(ctx.db, `payout:unknown:${r.deal_id}`, String(ctx.clock.now()));
        else if (ctx.clock.now() - first >= UNKNOWN_AFTER_SEC) failUnknown(ctx, r.deal_id);
      } else if (res.status === "failed" && /insufficient funds/i.test(res.error ?? "")) {
        // zecd built no transaction: the notes are not spendable yet (its own ZIP-315 rule wants about
        // 10 confirmations for money received from others). Nothing moved, so release the claim and retry.
        run(ctx.db, "UPDATE deal_payouts SET status = 'pending', opid = NULL, error = ? WHERE deal_id = ? AND status IN ('pending','sending') AND txid IS NULL", (res.error ?? "").slice(0, 200), r.deal_id);
        kvSet(ctx.db, `payout:retry:${r.deal_id}`, String(ctx.clock.now() + RETRY_DELAY_SEC));
        ctx.log.warn("payout not spendable yet, will retry", { dealId: r.deal_id });
      } else if (res.status === "failed") {
        tx(ctx.db, () => {
          if (run(ctx.db, "UPDATE deal_payouts SET status = 'failed', error = ? WHERE deal_id = ? AND status IN ('pending','sending') AND txid IS NULL", (res.error ?? "failed").slice(0, 200), r.deal_id).changes === 1) {
            logEvent(ctx, { type: "payout_failed", dealId: r.deal_id });
          }
        });
        ctx.log.error("payout failed, operator action needed", { dealId: r.deal_id });
      }
    } catch (e) {
      ctx.log.error("payout status check failed", { dealId: r.deal_id, error: String((e as Error).message) });
    }
  }

  // (d) confirmations
  for (const r of all<PayoutRow>(ctx.db, "SELECT * FROM deal_payouts WHERE status = 'sent' AND txid IS NOT NULL")) {
    try {
      const c = await escrow.txConfirmations(r.txid!);
      if (c === null || c < 1) continue;
      tx(ctx.db, () => {
        const now = ctx.clock.now();
        if (run(ctx.db, "UPDATE deal_payouts SET status = 'confirmed', confirmed_at = ? WHERE deal_id = ? AND status = 'sent'", now, r.deal_id).changes !== 1) return;
        const rel = r.kind === "release";
        if (!moveStatus(ctx, r.deal_id, [rel ? "releasing" : "refunding"], rel ? "released" : "refunded")) return;
        dealEvent(ctx, r.deal_id, rel ? "released" : "refunded", { txid: r.txid! });
        enqueue(ctx, rel ? { kind: "deal_released", dealId: r.deal_id, txid: r.txid! } : { kind: "deal_refunded", dealId: r.deal_id, txid: r.txid! });
      });
    } catch (e) {
      ctx.log.error("confirmation check failed", { dealId: r.deal_id, error: String((e as Error).message) });
    }
  }
}

/**
 * The wallet's tx for a payout row, found by its memo (restart safety). The memo alone is no proof: a wallet kept
 * across a database reset, or a restored backup, holds other rows' memos, so the note must also pay this row's
 * address and amount where zecd reports them. zecd lists the one receiver it paid, so a multi-receiver to_ua is
 * compared through its receivers. `clash`: notes with this memo exist, none of them pays this row's address and amount.
 */
async function findPayoutTx(escrow: ZecdClient, r: PayoutRow): Promise<{ txid: string; clash: boolean } | null> {
  const txid = await escrow.sentTxWithMemo(r.memo);
  if (!txid) return null;
  const notes = (await escrow.sentNotes()).filter((n) => n.memo === r.memo);
  if (notes.length === 0) return { txid, clash: false }; // no detail listed at all: the memo is all the wallet says
  const forms = notes.some((n) => n.address !== null && n.address !== r.to_ua) ? await escrow.receiversOf(r.to_ua) : [r.to_ua];
  const ours = notes.find((n) => (n.address === null || forms.includes(n.address)) && (n.zat === null || n.zat === r.zat));
  return ours ? { txid: ours.txid, clash: false } : { txid: notes[0]!.txid, clash: true };
}

/**
 * Ours: sent. A clash: failed for the operator, neither sent nor marked sent. Sending is not provably safe there:
 * if zecd wrote the recipient in a form we could not match, the payout may well be ours, and a second send pays twice.
 */
function takeFound(ctx: Ctx, r: PayoutRow, f: { txid: string; clash: boolean }): void {
  if (!f.clash) { markSent(ctx, r, f.txid); return; }
  tx(ctx.db, () => {
    const err = `memo clash: wallet tx ${f.txid} carries this memo but pays another address or amount; check the wallet`;
    if (run(ctx.db, "UPDATE deal_payouts SET status = 'failed', error = ? WHERE deal_id = ? AND status IN ('pending','sending') AND txid IS NULL", err.slice(0, 200), r.deal_id).changes === 1) {
      logEvent(ctx, { type: "payout_failed", dealId: r.deal_id, data: { note: "memo clash" } });
    }
  });
  ctx.log.error("payout memo is on a wallet tx that pays someone else, operator action needed", { dealId: r.deal_id, txid: f.txid });
}

function markSent(ctx: Ctx, r: PayoutRow, txid: string): void {
  tx(ctx.db, () => {
    if (run(ctx.db, "UPDATE deal_payouts SET txid = ?, status = 'sent', error = NULL WHERE deal_id = ? AND status IN ('pending','sending') AND txid IS NULL", txid, r.deal_id).changes !== 1) return;
    dealEvent(ctx, r.deal_id, r.kind === "release" ? "release_sent" : "refund_sent", { txid });
  });
}

/** The send may or may not have happened: stop, tell the operator, never resend on our own. */
function failUnknown(ctx: Ctx, dealId: number): void {
  tx(ctx.db, () => {
    const r = run(ctx.db, "UPDATE deal_payouts SET status = 'failed', error = 'send outcome unknown: check the wallet before retrying' WHERE deal_id = ? AND status IN ('pending','sending') AND txid IS NULL", dealId);
    if (r.changes === 1) logEvent(ctx, { type: "payout_failed", dealId, data: { note: "outcome unknown" } });
  });
  ctx.log.error("payout outcome unknown, operator action needed", { dealId });
}

/**
 * Startup check: Kepil payouts in the escrow wallet that this database did not make. A send is ours when one of our
 * payout rows holds its memo (a surplus note carries its release row's memo with "surplus"); every row is written
 * before its send, so anything else comes from another database on this wallet: one warning with the deal ids.
 */
export async function reportForeignPayouts(ctx: Ctx): Promise<number[]> {
  if (!ctx.escrow) return [];
  const ids = new Set<number>();
  for (const n of await ctx.escrow.sentNotes()) {
    const m = PAYOUT_MEMO_RE.exec(n.memo ?? "");
    if (!m) continue;
    const id = Number(m[1]);
    const rowMemo = `Kepil ${id} ${m[2] === "surplus" ? "release" : m[2]}${m[3] ?? ""}`;
    if (one(ctx.db, "SELECT 1 AS x FROM deal_payouts WHERE deal_id = ? AND memo = ?", id, rowMemo) === undefined) ids.add(id);
  }
  const list = [...ids].sort((a, b) => a - b);
  if (list.length > 0) {
    ctx.log.warn("the escrow wallet holds Kepil payouts this database did not make: the database was reset (or restored, or copied) " +
      "while the wallets were kept. New payout memos carry this install's tag and each found tx must pay its row's address and amount; " +
      "check those old deals by hand", { dealIds: list.slice(0, 50), tag: installTag(ctx.db) });
  }
  return list;
}

// ---------------------------------------------------------------- demo and admin
/** DEMO_MODE: "payment" = a simulated receipt for the price; "transfer" = the fake Telegram owner becomes the buyer. */
export async function simulateDeal(ctx: Ctx, token: string, step: "payment" | "transfer"): Promise<void> {
  // Simulated steps exist only in demo mode with the in-memory wallet: they must never move real money.
  if (!ctx.cfg.DEMO_MODE || !ctx.escrow || !ctx.escrow.simulated) throw new AppError("not_found", "Not found");
  const f = dealByToken(ctx, token);
  if (!f) throw new AppError("not_found", "Deal not found");
  const d = f.deal;
  if (step === "payment") {
    tx(ctx.db, () => {
      const cur = dealById(ctx, d.id)!;
      if (cur.status !== "awaiting_payment") throw new AppError("conflict", "The deal is not waiting for payment");
      const seen = one<{ s: number | null }>(ctx.db, "SELECT SUM(zat) AS s FROM receipts WHERE wallet = 'escrow' AND deal_id = ? AND confirmations >= 0", cur.id)?.s ?? 0;
      if (seen >= cur.price_zat) throw new AppError("conflict", "Already paid");
      insertSimulatedReceipt(ctx, { wallet: "escrow", addrIndex: cur.addr_index, zat: cur.price_zat - seen, memo: memo(cur.id) });
    });
  } else if (step === "transfer") {
    if (d.kind !== "tg_channel") throw new AppError("invalid", "Only channel deals have a transfer");
    if (d.status !== "awaiting_transfer") throw new AppError("conflict", "The deal is not waiting for the transfer");
    kvSet(ctx.db, `demo:transfer:${d.id}`, "1");
  } else {
    throw new AppError("invalid", "Unknown step");
  }
}

export function listDealsAdmin(ctx: Ctx): { id: number; status: string; kind: string; priceZec: string; feeZec: string; deliverBy: string | null; createdAt: string; lateZat: string }[] {
  return all<DealRow>(ctx.db, "SELECT * FROM deals ORDER BY id DESC").map((d) => ({
    id: d.id, status: d.status, kind: d.kind, priceZec: zatToZec(d.price_zat), feeZec: zatToZec(d.fee_zat),
    deliverBy: iso(d.deliver_by), createdAt: iso(d.created_at), lateZat: kvGet(ctx.db, `late:${d.id}`) ?? "0",
  }));
}
