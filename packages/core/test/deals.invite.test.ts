// Kepil invites (H1): the creator gets a single-use invite for the other side, never that side's token.
// Also: the migration of deals made before invites, and the Orchard receiver check on the real wallet.
import { afterEach, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import { acceptDeal, claimInvite, createDeal, dealById, dealDeadlines, getDealDTO, unifiedReceivers, type DealTerms } from "../src/deals.ts";
import { all, one, openDb } from "../src/db.ts";

const H = 3600, SELLER = "1001", BUYER = "2002", OTHER = "3003";
const addr = (k: TestKit, i: number) => k.watch.addressAt(9000 + i);
const svc = (k: TestKit, o: Partial<DealTerms> = {}): DealTerms => ({ kind: "service", assetRef: null, what: "Logo", priceZat: 5_000_000, deliverBy: k.clock.now() + 24 * H, acceptance: "buyer_confirms", lang: "en", ...o });

describe("invite codes", () => {
  it("a new deal has an invite that is neither side's token and does not act as one", async () => {
    const k = makeTestKit();
    const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: svc(k), address: await addr(k, 1) });
    expect(d.inviteCode).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect([d.sellerToken, d.buyerToken]).not.toContain(d.inviteCode);
    expect(dealById(k.ctx, d.dealId)!.invite_code).toBe(d.inviteCode);
    expect(await getDealDTO(k.ctx, d.inviteCode)).toBeNull();
    await expect(acceptDeal(k.ctx, d.inviteCode, { address: await addr(k, 2) })).rejects.toMatchObject({ code: "not_found" });
  });

  it("binds the first other account, then refuses the creator and a second account; the holder gets its token again", async () => {
    const k = makeTestKit();
    const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: svc(k), address: await addr(k, 1) });
    expect(claimInvite(k.ctx, d.inviteCode, SELLER)).toEqual({ status: "own_deal", dealId: d.dealId });
    expect(dealById(k.ctx, d.dealId)!.buyer_tg_id).toBeNull();
    expect(claimInvite(k.ctx, d.inviteCode, BUYER)).toEqual({ status: "claimed", dealId: d.dealId, role: "buyer", token: d.buyerToken });
    expect(dealById(k.ctx, d.dealId)!.buyer_tg_id).toBe(BUYER);
    expect(claimInvite(k.ctx, d.inviteCode, OTHER)).toEqual({ status: "used", dealId: d.dealId });
    expect(claimInvite(k.ctx, d.inviteCode, SELLER)).toEqual({ status: "own_deal", dealId: d.dealId });
    expect(claimInvite(k.ctx, d.inviteCode, BUYER)).toMatchObject({ status: "already_yours", token: d.buyerToken });
    expect(claimInvite(k.ctx, "no-such-invite-code-000", BUYER)).toBeNull();
    // A buyer-made deal invites the seller.
    const b = await createDeal(k.ctx, { role: "buyer", tgUserId: BUYER, terms: svc(k), address: await addr(k, 3) });
    expect(claimInvite(k.ctx, b.inviteCode, SELLER)).toMatchObject({ status: "claimed", role: "seller", token: b.sellerToken });
  });

  it("an unclaimed invite stops working once the offer is closed", async () => {
    const k = makeTestKit();
    const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: svc(k), address: await addr(k, 1) });
    k.clock.advance(25 * H);
    expect(claimInvite(k.ctx, d.inviteCode, BUYER)).toEqual({ status: "closed", dealId: d.dealId });
    dealDeadlines(k.ctx);
    expect(claimInvite(k.ctx, d.inviteCode, BUYER)).toEqual({ status: "closed", dealId: d.dealId });
    expect(dealById(k.ctx, d.dealId)!.buyer_tg_id).toBeNull();
  });

  it("the other side cannot accept without Telegram until it has taken the side through the invite", async () => {
    const k = makeTestKit();
    const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: svc(k), address: await addr(k, 1) });
    // A buyer token that leaked before the claim (the web API passes no Telegram id).
    await expect(acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2) })).rejects.toMatchObject({ code: "unauthorized" });
    expect(dealById(k.ctx, d.dealId)!.buyer_refund_ua).toBeNull();
    claimInvite(k.ctx, d.inviteCode, BUYER);
    const dto = await acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2) });
    expect(dto.status).toBe("awaiting_payment");
    expect(dealById(k.ctx, d.dealId)!.buyer_tg_id).toBe(BUYER);
  });
});

// ---------------------------------------------------------------- migration of deals made before invites
const OLD_DEALS_DDL = `CREATE TABLE deals (
  id INTEGER PRIMARY KEY, seller_token TEXT UNIQUE NOT NULL, buyer_token TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, terms_json TEXT NOT NULL,
  asset_ref TEXT, asset_chat_id TEXT, asset_snapshot TEXT, price_zat INTEGER NOT NULL, fee_zat INTEGER NOT NULL, price_tiyn_info INTEGER,
  created_by TEXT NOT NULL, seller_tg_id TEXT, buyer_tg_id TEXT, seller_accepted INTEGER NOT NULL DEFAULT 0, buyer_accepted INTEGER NOT NULL DEFAULT 0,
  seller_payout_ua TEXT, buyer_refund_ua TEXT, addr_index INTEGER UNIQUE NOT NULL, address TEXT NOT NULL, status TEXT NOT NULL,
  funded_zat INTEGER NOT NULL DEFAULT 0, pay_by INTEGER, deliver_by INTEGER, accept_by INTEGER, delivered_at INTEGER, dispute_json TEXT,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`;

interface LegacyRow { id: number; by: "seller" | "buyer"; status: string; sellerTg: string | null; buyerTg: string | null; sAcc: number; bAcc: number }
const LEGACY: LegacyRow[] = [
  { id: 1, by: "seller", status: "awaiting_payment", sellerTg: SELLER, buyerTg: BUYER, sAcc: 1, bAcc: 1 }, // claimed, running
  { id: 2, by: "seller", status: "offered", sellerTg: SELLER, buyerTg: null, sAcc: 1, bAcc: 0 },           // nobody opened the link yet
  { id: 3, by: "buyer", status: "released", sellerTg: SELLER, buyerTg: BUYER, sAcc: 1, bAcc: 1 },          // claimed, finished
  { id: 4, by: "seller", status: "in_progress", sellerTg: SELLER, buyerTg: null, sAcc: 1, bAcc: 1 },       // accepted on the web, no Telegram
];

let dir: string | null = null;
afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = null; });

function legacyDb(): string {
  dir = mkdtempSync(join(tmpdir(), "qaqpa-invite-"));
  const path = join(dir, "old.db");
  const db = new DatabaseSync(path);
  db.exec(OLD_DEALS_DDL);
  for (const r of LEGACY) {
    db.prepare(`INSERT INTO deals(id, seller_token, buyer_token, kind, terms_json, price_zat, fee_zat, created_by, seller_tg_id, buyer_tg_id, seller_accepted, buyer_accepted,
      seller_payout_ua, buyer_refund_ua, addr_index, address, status, deliver_by, created_at, updated_at) VALUES (?, ?, ?, 'service', '{}', 5000000, 50000, ?, ?, ?, ?, ?, 'utest1s', ?, ?, 'utest1d', ?, ?, 1, 1)`)
      .run(r.id, `old-seller-token-${r.id}xxxxx`, `old-buyer-token-${r.id}xxxxxx`, r.by, r.sellerTg, r.buyerTg, r.sAcc, r.bAcc, r.bAcc ? "utest1b" : null, 2000 + r.id, r.status, 1797674400 + 86400);
  }
  db.close();
  return path;
}

type Row = { id: number; seller_token: string; buyer_token: string; invite_code: string | null; seller_payout_ua: string | null; buyer_refund_ua: string | null; status: string };

describe("migration of deals made before invite codes", () => {
  it("adds the column, rotates only the other side's token, keeps the old link only where it was claimed, and runs once", () => {
    const path = legacyDb();
    const db = openDb(path);
    const rows = all<Row>(db, "SELECT * FROM deals ORDER BY id");
    const [r1, r2, r3, r4] = rows as [Row, Row, Row, Row];
    // The creator's own token stays; the other side's token is new.
    expect(r1.seller_token).toBe("old-seller-token-1xxxxx");
    expect(r1.buyer_token).not.toBe("old-buyer-token-1xxxxxx");
    expect(r3.buyer_token).toBe("old-buyer-token-3xxxxxx"); // a buyer-made deal: the seller's token was shared
    expect(r3.seller_token).not.toBe("old-seller-token-3xxxxx");
    for (const r of rows) expect(r.invite_code).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    // Claimed rows: the old share link becomes the invite. Unclaimed rows: it stops working.
    expect(r1.invite_code).toBe("old-buyer-token-1xxxxxx");
    expect(r3.invite_code).toBe("old-seller-token-3xxxxx");
    expect(r2.invite_code).not.toBe("old-buyer-token-2xxxxxx");
    expect(r4.invite_code).not.toBe("old-buyer-token-4xxxxxx");
    // Nothing else changed.
    expect(rows.map((r) => [r.status, r.seller_payout_ua, r.buyer_refund_ua])).toEqual([
      ["awaiting_payment", "utest1s", "utest1b"], ["offered", "utest1s", null], ["released", "utest1s", "utest1b"], ["in_progress", "utest1s", "utest1b"],
    ]);
    // The claimed running deal's other side gets its new page link; the open unclaimed offer's creator gets a new invite.
    expect(all<{ kind: string; payload: string }>(db, "SELECT kind, payload FROM outbox ORDER BY id")).toEqual([
      { kind: "deal_relinked", payload: JSON.stringify({ dealId: 1, role: "buyer" }) },
      { kind: "deal_invite", payload: JSON.stringify({ dealId: 2 }) },
    ]);
    expect(all<{ deal_id: number; data: string }>(db, "SELECT deal_id, data FROM events WHERE type = 'invite_migrated' ORDER BY deal_id").map((e) => [e.deal_id, JSON.parse(e.data).note]))
      .toEqual([[1, "claimed"], [2, "unclaimed"], [3, "claimed"], [4, "accepted_without_telegram"]]);
    db.close();

    // A second start changes nothing.
    const again = openDb(path);
    expect(all<Row>(again, "SELECT * FROM deals ORDER BY id")).toEqual(rows);
    expect(one<{ n: number }>(again, "SELECT COUNT(*) AS n FROM outbox")!.n).toBe(2);
    again.close();
  });

  it("after the migration the old link works only for the account that had claimed the side", () => {
    const path = legacyDb();
    const k = makeTestKit();
    k.ctx.db = openDb(path);
    const r1 = one<Row>(k.ctx.db, "SELECT * FROM deals WHERE id = 1")!;
    expect(claimInvite(k.ctx, "old-buyer-token-1xxxxxx", BUYER)).toEqual({ status: "already_yours", dealId: 1, role: "buyer", token: r1.buyer_token });
    expect(claimInvite(k.ctx, "old-buyer-token-1xxxxxx", OTHER)).toEqual({ status: "used", dealId: 1 });
    expect(claimInvite(k.ctx, "old-buyer-token-1xxxxxx", SELLER)).toEqual({ status: "own_deal", dealId: 1 });
    expect(claimInvite(k.ctx, "old-buyer-token-2xxxxxx", BUYER)).toBeNull(); // unclaimed: the old link is dead
    const r4 = one<Row>(k.ctx.db, "SELECT * FROM deals WHERE id = 4")!;
    expect(claimInvite(k.ctx, r4.invite_code!, OTHER)).toEqual({ status: "used", dealId: 4 }); // accepted without Telegram: nobody can take it
    k.ctx.db.close();
  });
});

// ---------------------------------------------------------------- Orchard receiver on the real wallet (F-DEAL-3)
// Synthetic unified addresses (random receiver bytes, valid encoding), made with a ZIP-316 encoder.
const UA = {
  testnetOrchardSapling: "utest1xrdhz8sv0hc8jyrldr0zyj2p3vznad34qte4z7j7y2ccs3dqe5juulal524gklwen70lz2grpd2c422yu8vf85cdjz7yhtk4fw9wyrcj644z2anr08hmlvsp6unqu2tte3q5kttpu4064pmwx7pwp0r7lnd9uz4u4wa93yrqvscf44wk",
  testnetOrchardOnly: "utest1src0xnfc05wjgqg3lte5m5c3spyh4sywl8t7cmsqa5agplgt0s7p803qlweef7ztjlv69j69kx5vl488e64v4dwf4rp2nw7ylgqvxa4m",
  testnetSaplingTransparent: "utest1prgt0m56tclvpgdrj4ufx5fl862rx0c4w0ccv0quzuj436jt4c6gaj86gq0f9mcl8ps2whn445a7cfj3tk5l4xpktq9v5cmmy9sxlqk45agv0p2dh3psx4tk3zesm248u4gvzy5mkgc",
  mainnetOrchardSapling: "u165nxztkwcdjhpp6etyqedqhhf9kjpecygrx9wv0quqklmfr8pyvctu8d5fera25z55gemf0xmp9ur8edqfedqg6e6qdggydmxmxu0whkgds7rtz7avupws7a7g2u0k6ka4ucsjeaeqyzxh79zprl3mlymwpgt0z9nrr3sc3a4u3kas3v",
};

describe("unified address receivers", () => {
  it("decodes the receiver typecodes and refuses a wrong network, a typo and random text", async () => {
    expect(unifiedReceivers(UA.testnetOrchardSapling, "utest")).toEqual([2, 3]);
    expect(unifiedReceivers(UA.testnetOrchardOnly, "utest")).toEqual([3]);
    expect(unifiedReceivers(UA.testnetSaplingTransparent, "utest")).toEqual([0, 2]);
    expect(unifiedReceivers(UA.mainnetOrchardSapling, "u")).toEqual([2, 3]);
    expect(unifiedReceivers(UA.mainnetOrchardSapling, "utest")).toBeNull();
    const typo = UA.testnetOrchardOnly.slice(0, 30) + (UA.testnetOrchardOnly[30] === "q" ? "p" : "q") + UA.testnetOrchardOnly.slice(31);
    expect(unifiedReceivers(typo, "utest")).toBeNull();
    expect(unifiedReceivers(UA.testnetOrchardOnly.toUpperCase(), "utest")).toBeNull();
    expect(unifiedReceivers(await makeTestKit().escrow.addressAt(1), "utest")).toBeNull(); // the in-memory wallet's random text
  });

  it("on the real wallet a deal address needs an Orchard receiver; the in-memory wallet keeps its prefix check", async () => {
    const k = makeTestKit();
    Object.defineProperty(k.escrow, "simulated", { value: false });
    const make = (address: string) => createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: svc(k), address });
    await expect(make(UA.testnetSaplingTransparent)).rejects.toMatchObject({ code: "invalid", message: expect.stringContaining("Orchard") });
    await expect(make(await addr(k, 1))).rejects.toMatchObject({ code: "invalid", message: expect.stringContaining("not a valid unified address") });
    const d = await make(UA.testnetOrchardOnly);
    claimInvite(k.ctx, d.inviteCode, BUYER);
    await expect(acceptDeal(k.ctx, d.buyerToken, { address: UA.testnetSaplingTransparent, tgUserId: BUYER })).rejects.toMatchObject({ code: "invalid" });
    expect((await acceptDeal(k.ctx, d.buyerToken, { address: UA.testnetOrchardSapling, tgUserId: BUYER })).status).toBe("awaiting_payment");

    const sim = makeTestKit();
    expect((await createDeal(sim.ctx, { role: "seller", tgUserId: SELLER, terms: svc(sim), address: await addr(sim, 1) })).dealId).toBeGreaterThan(0);
  });
});
