import { beforeEach, describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "@qaqpa/core/testing";
import { all, one, run } from "@qaqpa/core/db";
import { enqueue } from "@qaqpa/core/common";
import { deliverOutbox } from "../src/bot/notifier.ts";

let k: TestKit;
const T0 = 1797674400;

function seedPass(over: { pending?: number; expires?: number | null; user?: string | null } = {}) {
  const now = k.clock.now();
  run(k.ctx.db, "INSERT INTO plans(id, slug, title, chat_id, price_tiyn, grace_sec, created_at) VALUES (1, 'club', 'Club', '-100500', 500000, 86400, ?)", now);
  const user = over.user === undefined ? "777" : over.user;
  run(k.ctx.db, "INSERT INTO passes(id, plan_id, addr_index, address, token, tg_user_id, tg_user_chat_id, join_request_pending, status, expires_at, created_at, updated_at) VALUES (1, 1, 1001, 'utest1x', 'tok-pass-1', ?, ?, ?, 'active', ?, ?, ?)",
    user, user, over.pending ?? 0, over.expires === undefined ? T0 + 30 * 86400 : over.expires, now, now);
}
function seedDeal(kind = "tg_channel") {
  const terms = JSON.stringify({ kind, assetRef: "@demo_channel", what: "Channel", priceZat: 5000000, deliverBy: T0 + 86400, acceptance: "bot_owner_check", lang: "en" });
  run(k.ctx.db, "INSERT INTO deals(id, seller_token, buyer_token, kind, terms_json, price_zat, fee_zat, created_by, seller_tg_id, buyer_tg_id, addr_index, address, status, created_at, updated_at) VALUES (7, 'seller-tok', 'buyer-tok', ?, ?, 5000000, 50000, 'seller', '1001', '2002', 2001, 'uaddr', 'funded', ?, ?)", kind, terms, T0, T0);
}
const outbox = () => all<{ id: number; kind: string; payload: string; sent_at: number | null; attempts: number; last_error: string | null }>(k.ctx.db, "SELECT * FROM outbox ORDER BY id");

beforeEach(() => { k = makeTestKit(); });

describe("deliverOutbox: passes", () => {
  it("tells the subscriber the payment is seen, without approving anything yet", async () => {
    seedPass({ pending: 1 });
    run(k.ctx.db, "UPDATE passes SET status = 'seen', expires_at = NULL WHERE id = 1");
    enqueue(k.ctx, { kind: "pass_seen", passId: 1 });
    expect(await deliverOutbox(k.ctx)).toBe(1);
    expect(k.tg.calls.map((c) => c.op)).toEqual(["send"]);
    const dm = k.tg.calls[0]!;
    expect(dm).toMatchObject({ op: "send", chatId: "777" });
    if (dm.op === "send") { expect(dm.text).toContain("1001"); expect(dm.buttons).toBeUndefined(); }
    expect(one<{ p: number }>(k.ctx.db, "SELECT join_request_pending AS p FROM passes WHERE id = 1")!.p).toBe(1);
  });

  it("approves a pending join request, then DMs the welcome with expiry and the pass link", async () => {
    seedPass({ pending: 1 });
    enqueue(k.ctx, { kind: "pass_activated", passId: 1 });
    expect(await deliverOutbox(k.ctx)).toBe(1);
    expect(k.tg.calls.map((c) => c.op)).toEqual(["approve", "send"]);
    expect(k.tg.calls[0]).toMatchObject({ op: "approve", chatId: "-100500", userId: "777" });
    const dm = k.tg.calls[1]!;
    expect(dm).toMatchObject({ op: "send", chatId: "777" });
    if (dm.op === "send") {
      expect(dm.text).toContain("18.01.2027");
      expect(dm.buttons?.[0]?.[0]?.url).toBe("http://localhost:3100/p/tok-pass-1");
    }
    expect(one<{ p: number }>(k.ctx.db, "SELECT join_request_pending AS p FROM passes WHERE id = 1")!.p).toBe(0);
    expect(outbox()[0]!.sent_at).not.toBeNull();
  });

  it("is sent once: a second run does nothing", async () => {
    seedPass(); enqueue(k.ctx, { kind: "pass_renewed", passId: 1 });
    await deliverOutbox(k.ctx); await deliverOutbox(k.ctx);
    expect(k.tg.calls.filter((c) => c.op === "send")).toHaveLength(1);
  });

  it("says 'forever' for a lifetime pass and skips approve when nothing is pending", async () => {
    seedPass({ expires: null }); enqueue(k.ctx, { kind: "pass_activated", passId: 1 });
    await deliverOutbox(k.ctx);
    expect(k.tg.calls.map((c) => c.op)).toEqual(["send"]);
    expect(k.tg.sentTo("777")[0]).toContain("навсегда");
  });

  it("pass_transparent DMs the one-time warning with the pass number and no buttons", async () => {
    seedPass(); enqueue(k.ctx, { kind: "pass_transparent", passId: 1 });
    expect(await deliverOutbox(k.ctx)).toBe(1);
    expect(k.tg.calls.map((c) => c.op)).toEqual(["send"]);
    const dm = k.tg.calls[0]!;
    if (dm.op === "send") { expect(dm.text).toContain("1001"); expect(dm.text).toContain("блокчейн"); expect(dm.buttons).toBeUndefined(); }
    expect(outbox()[0]!.sent_at).not.toBeNull();
  });

  it("closes the row without a DM when no Telegram user is bound", async () => {
    seedPass({ user: null }); enqueue(k.ctx, { kind: "pass_activated", passId: 1 });
    await deliverOutbox(k.ctx);
    expect(k.tg.calls).toHaveLength(0);
    expect(outbox()[0]!.sent_at).not.toBeNull();
  });

  it("pass_removed kicks, DMs the renew link, and scrubs the ids", async () => {
    seedPass();
    enqueue(k.ctx, { kind: "pass_removed", passId: 1, chatId: "-100500", tgUserId: "777", tgUserChatId: "777" });
    await deliverOutbox(k.ctx);
    expect(k.tg.calls.map((c) => c.op)).toEqual(["remove", "send"]);
    expect(outbox()[0]!.payload).toBe("{}");
  });

  it("retries a refused DM, then gives up after 5 attempts", async () => {
    seedPass(); k.tg.unreachable.add("777");
    enqueue(k.ctx, { kind: "pass_reminder", passId: 1, offsetSec: 86400 });
    for (let n = 1; n <= 4; n++) {
      await deliverOutbox(k.ctx);
      expect(outbox()[0]).toMatchObject({ sent_at: null, attempts: n });
    }
    await deliverOutbox(k.ctx);
    expect(outbox()[0]).toMatchObject({ attempts: 5, last_error: "gave up" });
    expect(outbox()[0]!.sent_at).not.toBeNull();
    await deliverOutbox(k.ctx);
    expect(outbox()[0]!.attempts).toBe(5);
  });

  it("delivers oldest first and respects max", async () => {
    seedPass();
    enqueue(k.ctx, { kind: "pass_renewed", passId: 1 }); enqueue(k.ctx, { kind: "pass_grace", passId: 1 }); enqueue(k.ctx, { kind: "pass_partial", passId: 1 });
    expect(await deliverOutbox(k.ctx, 2)).toBe(2);
    expect(outbox().map((r) => r.sent_at !== null)).toEqual([true, true, false]);
  });
});

describe("deliverOutbox: deals", () => {
  it("funded channel deal: seller gets transfer steps, buyer gets money held, each with their own page link", async () => {
    seedDeal(); enqueue(k.ctx, { kind: "deal_funded", dealId: 7 });
    await deliverOutbox(k.ctx);
    const s = k.tg.calls.find((c) => c.op === "send" && c.chatId === "1001");
    const b = k.tg.calls.find((c) => c.op === "send" && c.chatId === "2002");
    expect(s && s.op === "send" && s.text).toContain("Transfer ownership");
    expect(s && s.op === "send" && JSON.stringify(s.buttons)).toContain("/d/seller-tok");
    expect(s && s.op === "send" && JSON.stringify(s.buttons)).not.toContain("buyer-tok");
    expect(b && b.op === "send" && JSON.stringify(b.buttons)).toContain("/d/buyer-tok");
  });

  it("delivered: only the buyer, with Received / Problem buttons", async () => {
    seedDeal("service"); enqueue(k.ctx, { kind: "deal_delivered", dealId: 7 });
    await deliverOutbox(k.ctx);
    expect(k.tg.sentTo("1001")).toHaveLength(0);
    const c = k.tg.calls[0]!;
    expect(c.op === "send" && JSON.stringify(c.buttons)).toContain("d:rcv:buyer-tok");
    expect(c.op === "send" && JSON.stringify(c.buttons)).toContain("d:prb:buyer-tok");
  });

  it("a retry does not message the side that already got it", async () => {
    seedDeal(); k.tg.unreachable.add("2002");
    enqueue(k.ctx, { kind: "deal_released", dealId: 7, txid: "abc" });
    await deliverOutbox(k.ctx);
    expect(outbox()[0]!.sent_at).toBeNull();
    k.tg.unreachable.clear();
    await deliverOutbox(k.ctx);
    expect(k.tg.sentTo("1001")).toHaveLength(1);
    expect(k.tg.sentTo("2002")).toHaveLength(2); // one refused attempt recorded by the fake, one delivered
    expect(outbox()[0]!.sent_at).not.toBeNull();
  });

  // Rows the db.ts migration writes with raw SQL for deals made before invite codes (same shape as enqueue()).
  const queueRaw = (kind: string, payload: Record<string, unknown>) =>
    run(k.ctx.db, "INSERT INTO outbox(kind, payload, created_at) VALUES (?, ?, ?)", kind, JSON.stringify(payload), T0);

  it("deal_relinked: only the named side gets its new page link", async () => {
    seedDeal(); queueRaw("deal_relinked", { dealId: 7, role: "buyer" });
    expect(await deliverOutbox(k.ctx)).toBe(1);
    expect(k.tg.sentTo("1001")).toHaveLength(0);
    const b = k.tg.calls.find((c) => c.op === "send" && c.chatId === "2002");
    expect(b && b.op === "send" && b.text).toContain("/d/buyer-tok");
    expect(b && b.op === "send" && JSON.stringify(b)).not.toContain("seller-tok");
  });

  it("deal_relinked: re-sends the buttons for the deal's current step with the new token", async () => {
    const cases: { kind: string; status: string; role: "seller" | "buyer"; accepted?: number; data: string[] }[] = [
      { kind: "service", status: "offered", role: "buyer", data: ["d:acc:buyer-tok", "d:dec:buyer-tok"] },
      { kind: "service", status: "offered", role: "buyer", accepted: 1, data: [] },
      { kind: "service", status: "delivered", role: "buyer", data: ["d:rcv:buyer-tok", "d:prb:buyer-tok"] },
      { kind: "service", status: "delivered", role: "seller", data: [] },
      { kind: "service", status: "in_progress", role: "seller", data: ["d:dlv:seller-tok"] },
      { kind: "tg_channel", status: "awaiting_transfer", role: "buyer", data: [] },
      { kind: "service", status: "verified", role: "buyer", data: [] },
    ];
    for (const c of cases) {
      k = makeTestKit();
      seedDeal(c.kind);
      run(k.ctx.db, `UPDATE deals SET status = ?, ${c.role}_accepted = ? WHERE id = 7`, c.status, c.accepted ?? 0);
      queueRaw("deal_relinked", { dealId: 7, role: c.role });
      expect(await deliverOutbox(k.ctx)).toBe(1);
      const sends = k.tg.calls.filter((x) => x.op === "send");
      expect(sends).toHaveLength(1);
      const m = sends[0]!;
      if (m.op !== "send") throw new Error("not a send");
      const own = c.role === "seller" ? "seller-tok" : "buyer-tok";
      const other = c.role === "seller" ? "buyer-tok" : "seller-tok";
      expect(m.chatId, `${c.status} ${c.role}`).toBe(c.role === "seller" ? "1001" : "2002");
      expect(m.buttons?.flat().flatMap((b) => (b.data ? [b.data] : [])), `${c.status} ${c.role}`).toEqual(c.data);
      expect(m.buttons?.at(-1)).toEqual([{ text: "Deal page", url: `http://localhost:3100/d/${own}` }]); // page button last
      expect(JSON.stringify(m)).not.toContain(other);
    }
  });

  it("deal_invite: only the creator gets the new share link with the invite, never the other side's token", async () => {
    seedDeal("service");
    run(k.ctx.db, "UPDATE deals SET status = 'offered', buyer_tg_id = NULL, invite_code = 'invite-code-7xxxxxxxxx' WHERE id = 7");
    queueRaw("deal_invite", { dealId: 7 });
    expect(await deliverOutbox(k.ctx)).toBe(1);
    const s = k.tg.calls.find((c) => c.op === "send" && c.chatId === "1001");
    expect(s && s.op === "send" && s.text).toContain("start=d_invite-code-7xxxxxxxxx");
    expect(s && s.op === "send" && JSON.stringify(s)).not.toContain("buyer-tok");
    expect(k.tg.calls.filter((c) => c.op === "send")).toHaveLength(1);
  });

  it("deal_relinked and deal_invite are OutboxMsg kinds: enqueued like any other, both render", async () => {
    seedDeal("service");
    run(k.ctx.db, "UPDATE deals SET status = 'offered', invite_code = 'invite-code-7xxxxxxxxx' WHERE id = 7");
    enqueue(k.ctx, { kind: "deal_relinked", dealId: 7, role: "seller" });
    enqueue(k.ctx, { kind: "deal_invite", dealId: 7 });
    // the stored rows match what the migration writes
    expect(outbox().map((r) => [r.kind, r.payload])).toEqual([["deal_relinked", JSON.stringify({ dealId: 7, role: "seller" })], ["deal_invite", JSON.stringify({ dealId: 7 })]]);
    expect(await deliverOutbox(k.ctx)).toBe(2);
    const toSeller = k.tg.sentTo("1001");
    expect(toSeller).toHaveLength(2);
    expect(toSeller[0]).toContain("/d/seller-tok"); // relinked: the seller's own new page
    expect(toSeller[1]).toContain("start=d_invite-code-7xxxxxxxxx"); // invite: the creator's new share link
    expect(JSON.stringify(k.tg.calls)).not.toContain("buyer-tok");
    expect(outbox().map((r) => [r.sent_at !== null, r.last_error])).toEqual([[true, null], [true, null]]);
  });

  it("a row of an unknown kind is closed with 'unknown kind' and sends nothing", async () => {
    seedDeal(); seedPass();
    queueRaw("deal_from_the_future", { dealId: 7 }); queueRaw("pass_from_the_future", { passId: 1 }); queueRaw("mystery", {});
    expect(await deliverOutbox(k.ctx)).toBe(0);
    expect(k.tg.calls).toHaveLength(0);
    expect(outbox().map((r) => [r.sent_at !== null, r.last_error])).toEqual([[true, "unknown kind"], [true, "unknown kind"], [true, "unknown kind"]]);
  });

  it("deal_invite for an offer that is no longer open sends nothing", async () => {
    seedDeal("service");
    run(k.ctx.db, "UPDATE deals SET invite_code = 'invite-code-7xxxxxxxxx' WHERE id = 7");
    queueRaw("deal_invite", { dealId: 7 });
    expect(await deliverOutbox(k.ctx)).toBe(0);
    expect(k.tg.calls).toHaveLength(0);
    expect(outbox()[0]!.sent_at).not.toBeNull();
  });
});
