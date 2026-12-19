// Handler tests. Tests marked [core] call passes.ts / deals.ts / terms.ts and may fail with "not implemented" until those land.
import { beforeEach, describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "@qaqpa/core/testing";
import { all, one, run } from "@qaqpa/core/db";
import { handleConvCallback, handleDealCallback, handleDealCommand, handleJoinRequest, handlePassCallback, handleStart, handleText } from "../src/bot/handlers.ts";
import { createApp } from "../src/http/app.ts";
import { pollWallet } from "@qaqpa/core/receipts";
import { settleDeals } from "@qaqpa/core/deals";

let k: TestKit;
const T0 = 1797674400;
const U = { userId: "777", chatId: "777", langCode: "en" };

function seedPlan(slug = "club", chat = "-100500", link: string | null = null) {
  run(k.ctx.db, "INSERT INTO plans(slug, title, chat_id, invite_link, price_tiyn, grace_sec, created_at) VALUES (?, 'Club', ?, ?, 500000, 0, ?)", slug, chat, link, T0);
}
const sent = (id: string) => k.tg.sentTo(id);
/** The Confirm button of the newest terms card in this chat: "n:ok:<card>" (BOT-9). */
const okButton = (chatId: string) => {
  for (const c of [...k.tg.calls].reverse()) {
    const hit = c.op === "send" && c.chatId === chatId ? c.buttons?.flat().find((b) => b.data?.startsWith("n:ok:")) : undefined;
    if (hit) return hit.data!;
  }
  throw new Error("no terms card");
};

beforeEach(() => { k = makeTestKit(); });

describe("join requests", () => {
  it("ignores a chat with no active plan", async () => {
    expect(await handleJoinRequest(k.ctx, { chatId: "-1", userId: "777", userChatId: "777" })).toBe("ignored");
    expect(k.tg.calls).toHaveLength(0);
  });

  it("an active pass is approved at once and welcomed back (no core call)", async () => {
    seedPlan();
    run(k.ctx.db, "INSERT INTO passes(plan_id, addr_index, address, token, tg_user_id, status, expires_at, created_at, updated_at) VALUES (1, 1001, 'u', 'tok-existing-1', '777', 'active', ?, ?, ?)", T0 + 99999, T0, T0);
    expect(await handleJoinRequest(k.ctx, { ...U, chatId: "-100500", userChatId: "777" })).toBe("welcome_back");
    expect(k.tg.calls.map((c) => c.op)).toEqual(["approve", "send"]);
    expect(one<{ p: number }>(k.ctx.db, "SELECT join_request_pending AS p FROM passes")!.p).toBe(0);
  });

  it("[core] a new request creates a pass and DMs the checkout link", async () => {
    seedPlan();
    expect(await handleJoinRequest(k.ctx, { chatId: "-100500", userId: "777", userChatId: "777", langCode: "en" })).toBe("checkout");
    const dm = k.tg.calls.find((c) => c.op === "send");
    expect(dm && dm.op === "send" && dm.buttons?.[0]?.[0]?.url).toMatch(/\/p\//);
    expect(one<{ j: number }>(k.ctx.db, "SELECT join_request_pending AS j FROM passes")!.j).toBe(1);
  });
});

describe("pay inside Telegram", () => {
  async function requested() {
    seedPlan();
    await handleJoinRequest(k.ctx, { chatId: "-100500", userId: "777", userChatId: "777", langCode: "en" });
    const dm = k.tg.calls.find((c) => c.op === "send");
    const data = dm && dm.op === "send" ? dm.buttons?.[1]?.[0]?.data : undefined;
    expect(data).toMatch(/^p:chat:/);
    return data!;
  }

  it("shows the exact amount and the pass address with copy buttons", async () => {
    const data = await requested();
    await handlePassCallback(k.ctx, { ...U, data });
    const pass = one<{ address: string; addr_index: number }>(k.ctx.db, "SELECT address, addr_index FROM passes")!;
    const last = k.tg.calls.filter((c) => c.op === "send").at(-1)!;
    expect(last.op === "send" && last.text).toContain(pass.address);
    expect(last.op === "send" && last.text).toContain(`Pass no. ${pass.addr_index}`);
    const copies = last.op === "send" ? last.buttons![0]!.map((b) => b.copy) : [];
    expect(copies[1]).toBe(pass.address);
    expect(copies[0]).toMatch(/^0\.\d{8}$/); // a dot, eight decimals: what wallets accept
  });

  it("refuses someone else's pass token", async () => {
    const data = await requested();
    await handlePassCallback(k.ctx, { userId: "999", chatId: "999", langCode: "en", data });
    const last = k.tg.calls.filter((c) => c.op === "send").at(-1)!;
    expect(last.op === "send" && last.chatId).toBe("999");
    expect(last.op === "send" && last.text).not.toMatch(/utest|0\.\d{8}/);
  });

  it("says so when the pass is already paid", async () => {
    const data = await requested();
    run(k.ctx.db, "UPDATE passes SET status = 'active', expires_at = ?", T0 + 99999);
    await handlePassCallback(k.ctx, { ...U, data });
    expect(sent("777").at(-1)).toMatch(/already paid/);
  });
});

describe("/start", () => {
  it("shows the welcome without a parameter", async () => {
    await handleStart(k.ctx, { ...U, param: "" });
    expect(sent("777")[0]).toContain("testnet");
  });

  it("[core] binds a pass token", async () => {
    seedPlan();
    run(k.ctx.db, "INSERT INTO passes(plan_id, addr_index, address, token, status, created_at, updated_at) VALUES (1, 1001, 'u', 'tok-existing-1', 'awaiting', ?, ?)", T0, T0);
    await handleStart(k.ctx, { ...U, param: "tok-existing-1" });
    expect(sent("777")).toHaveLength(1);
  });
});

describe("/deal conversation", () => {
  it("asks for the role with two buttons", async () => {
    await handleDealCommand(k.ctx, U);
    const c = k.tg.calls[0]!;
    expect(c.op === "send" && c.buttons?.[0]?.map((b) => b.data)).toEqual(["n:role:seller", "n:role:buyer"]);
  });

  it("rate limits /deal to 5 per hour, then allows again", async () => {
    for (let n = 0; n < 5; n++) await handleDealCommand(k.ctx, U);
    await handleDealCommand(k.ctx, U);
    expect(sent("777")[5]).toContain("Too many");
    k.clock.advance(3601);
    await handleDealCommand(k.ctx, U);
    expect(sent("777")[6]).toContain("Kepil");
  });

  it("the /deal limit is kept in kv under a hash, so a restart does not reset it", async () => {
    for (let n = 0; n < 5; n++) await handleDealCommand(k.ctx, U);
    const rows = all<{ key: string; value: string }>(k.ctx.db, "SELECT key, value FROM kv WHERE key LIKE 'dealstarts:%'");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.key).not.toContain("777");
    expect(rows[0]!.value.split(",")).toHaveLength(5);

    // A restart: a new process (no in-memory state) on the same database.
    const restarted = makeTestKit();
    restarted.clock.t = k.clock.now() + 60;
    for (const r of rows) run(restarted.ctx.db, "INSERT INTO kv(key, value) VALUES (?, ?)", r.key, r.value);
    await handleDealCommand(restarted.ctx, U);
    expect(restarted.tg.sentTo("777").at(-1)).toContain("Too many new deals");
    // Another user is not affected, and the first one may start again an hour after their first /deal.
    await handleDealCommand(restarted.ctx, { userId: "888", chatId: "888", langCode: "en" });
    expect(restarted.tg.sentTo("888").at(-1)).toContain("Kepil");
    restarted.clock.advance(3600);
    await handleDealCommand(restarted.ctx, U);
    expect(restarted.tg.sentTo("777").at(-1)).toContain("Kepil");
  });

  it("plain text with no conversation shows help; the role button asks for the description", async () => {
    await handleText(k.ctx, { ...U, text: "hello" });
    expect(sent("777")[0]).toContain("/deal");
    await handleDealCommand(k.ctx, U);
    await handleConvCallback(k.ctx, { ...U, data: "n:role:seller" });
    expect(sent("777")[2]).toContain("Describe the deal");
  });

  it("expires after 30 minutes", async () => {
    await handleDealCommand(k.ctx, U);
    k.clock.advance(31 * 60);
    await handleConvCallback(k.ctx, { ...U, data: "n:role:seller" });
    expect(sent("777")[1]).toContain("timed out");
  });

  it("[core] a full draft shows the card, then the address creates the deal", async () => {
    await handleDealCommand(k.ctx, U);
    await handleConvCallback(k.ctx, { ...U, data: "n:role:seller" });
    k.ai.answers.push(JSON.stringify({ kind: "service", asset_ref: null, what: "Logo design", price_zec: "0.05", deliver_by: new Date((T0 + 86400) * 1000).toISOString(), acceptance: "buyer_confirms", missing: [], lang: "en" }));
    await handleText(k.ctx, { ...U, text: "I design a logo for 0.05 ZEC by tomorrow" });
    expect(sent("777").at(-1)).toContain("Deal terms");
    await handleConvCallback(k.ctx, { ...U, data: okButton(U.chatId) });
    expect(sent("777").at(-1)).toContain("address");
    await handleText(k.ctx, { ...U, text: await k.escrow.addressAt(1) });
    expect(sent("777").at(-1)).toContain("t.me/qaqpa_demo_bot?start=d_");
  });
});

describe("deal buttons", () => {
  it("[core] an unknown token answers 'not found'", async () => {
    await handleDealCallback(k.ctx, { userId: "999", chatId: "999", langCode: "en", data: "d:dlv:no-such-token" });
    expect(sent("999")[0]).toContain("not found");
  });
});

// ---------------------------------------------------------------- H1: the share link is a single-use invite
const SELLER = { userId: "1001", chatId: "1001", langCode: "en" };
const BUYER = { userId: "2002", chatId: "2002", langCode: "en" };
const STRANGER = { userId: "3003", chatId: "3003", langCode: "en" };
type DealIds = { id: number; seller_token: string; buyer_token: string; invite_code: string; buyer_tg_id: string | null };

async function sellerCreatesDeal(): Promise<{ invite: string; deal: DealIds }> {
  await handleDealCommand(k.ctx, SELLER);
  await handleConvCallback(k.ctx, { ...SELLER, data: "n:role:seller" });
  k.ai.answers.push(JSON.stringify({ kind: "service", asset_ref: null, what: "Logo design", price_zec: "0.05", deliver_by: new Date((T0 + 86400) * 1000).toISOString(), acceptance: "buyer_confirms", missing: [] }));
  await handleText(k.ctx, { ...SELLER, text: "I design a logo for 0.05 ZEC by tomorrow" });
  await handleConvCallback(k.ctx, { ...SELLER, data: okButton(SELLER.chatId) });
  await handleText(k.ctx, { ...SELLER, text: await k.escrow.addressAt(9001) });
  const invite = /start=d_([A-Za-z0-9_-]+)/.exec(sent(SELLER.chatId).at(-1)!)![1]!;
  return { invite, deal: one<DealIds>(k.ctx.db, "SELECT * FROM deals ORDER BY id DESC LIMIT 1")! };
}
const lastSend = (chatId: string) => k.tg.calls.filter((c) => c.op === "send" && c.chatId === chatId).at(-1) as { text: string; buttons?: { text: string; data?: string; url?: string }[][] };
const everythingSentTo = (chatId: string) => JSON.stringify(k.tg.calls.filter((c) => c.op === "send" && c.chatId === chatId));

describe("Kepil invite links", () => {
  it("the creator gets an invite, never the other side's token; the buyer who opens it gets their own side privately", async () => {
    const { invite, deal } = await sellerCreatesDeal();
    expect(invite).toBe(deal.invite_code);
    expect(everythingSentTo(SELLER.chatId)).not.toContain(deal.buyer_token);

    // The seller opening their own invite is refused and learns nothing.
    await handleStart(k.ctx, { ...SELLER, param: `d_${invite}` });
    expect(sent(SELLER.chatId).at(-1)).toContain("does not work from your own account");
    expect(everythingSentTo(SELLER.chatId)).not.toContain(deal.buyer_token);
    expect(one<DealIds>(k.ctx.db, "SELECT * FROM deals WHERE id = ?", deal.id)!.buyer_tg_id).toBeNull();

    // The buyer opens it: the side is bound to the buyer and the buyer's own token comes only to the buyer's chat.
    await handleStart(k.ctx, { ...BUYER, param: `d_${invite}` });
    const offer = lastSend(BUYER.chatId);
    expect(offer.text).toContain("You are the buyer");
    expect(offer.buttons?.[0]?.map((b) => b.data)).toEqual([`d:acc:${deal.buyer_token}`, `d:dec:${deal.buyer_token}`]);
    expect(offer.buttons?.[1]?.[0]?.url).toContain(`/d/${deal.buyer_token}`);
    expect(one<DealIds>(k.ctx.db, "SELECT * FROM deals WHERE id = ?", deal.id)!.buyer_tg_id).toBe(BUYER.userId);

    // A second account is refused; the buyer can open it again.
    await handleStart(k.ctx, { ...STRANGER, param: `d_${invite}` });
    expect(sent(STRANGER.chatId).at(-1)).toContain("already been used");
    expect(everythingSentTo(STRANGER.chatId)).not.toContain(deal.buyer_token);
    await handleStart(k.ctx, { ...BUYER, param: `d_${invite}` });
    expect(lastSend(BUYER.chatId).buttons?.[0]?.[0]?.data).toBe(`d:acc:${deal.buyer_token}`);

    // The buyer accepts with the button and a refund address; the seller still never saw the buyer's token.
    await handleDealCallback(k.ctx, { ...BUYER, data: `d:acc:${deal.buyer_token}` });
    await handleText(k.ctx, { ...BUYER, text: await k.escrow.addressAt(9002) });
    expect(sent(BUYER.chatId).at(-1)).toContain("You accepted");
    expect(one<{ status: string }>(k.ctx.db, "SELECT status FROM deals WHERE id = ?", deal.id)!.status).toBe("awaiting_payment");
    expect(everythingSentTo(SELLER.chatId)).not.toContain(deal.buyer_token);
  });

  it("a side's buttons work only for the account bound to that side", async () => {
    const { invite, deal } = await sellerCreatesDeal();
    // Even before the buyer claims it, nobody else can use the buyer's token in the bot.
    await handleDealCallback(k.ctx, { ...STRANGER, data: `d:acc:${deal.buyer_token}` });
    expect(sent(STRANGER.chatId).at(-1)).toContain("not for your account");
    await handleStart(k.ctx, { ...BUYER, param: `d_${invite}` });
    await handleDealCallback(k.ctx, { ...SELLER, data: `d:dec:${deal.buyer_token}` });
    expect(sent(SELLER.chatId).at(-1)).toContain("not for your account");
    expect(one<{ status: string }>(k.ctx.db, "SELECT status FROM deals WHERE id = ?", deal.id)!.status).toBe("offered");
  });

  it("an invite for a closed offer is refused", async () => {
    const { invite } = await sellerCreatesDeal();
    k.clock.advance(2 * 86400);
    await handleStart(k.ctx, { ...BUYER, param: `d_${invite}` });
    expect(sent(BUYER.chatId).at(-1)).toContain("deal is closed");
  });
});

// ---------------------------------------------------------------- G16: a leaked page link over HTTP
describe("a leaked deal page link over HTTP", () => {
  it("cannot accept, decline, deliver, confirm or dispute for a side bound to Telegram; that side's bot buttons can", async () => {
    k = makeTestKit({ DEMO_MODE: false });
    const app = createApp(k.ctx);
    const post = async (path: string, body: unknown = {}) => {
      const r = await app.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      return { status: r.status, code: ((await r.json()) as { error?: { code: string } }).error?.code };
    };
    const status = (id: number) => one<{ status: string }>(k.ctx.db, "SELECT status FROM deals WHERE id = ?", id)!.status;
    const { invite, deal } = await sellerCreatesDeal();
    await handleStart(k.ctx, { ...BUYER, param: `d_${invite}` });

    // The buyer's page link leaked before the buyer accepted; the seller's link leaked too.
    expect(await post(`/api/deals/${deal.buyer_token}/accept`, { address: await k.escrow.addressAt(9003) })).toEqual({ status: 401, code: "unauthorized" });
    expect(await post(`/api/deals/${deal.seller_token}/decline`)).toEqual({ status: 401, code: "unauthorized" });
    expect(status(deal.id)).toBe("offered");

    await handleDealCallback(k.ctx, { ...BUYER, data: `d:acc:${deal.buyer_token}` });
    await handleText(k.ctx, { ...BUYER, text: await k.escrow.addressAt(9002) });
    k.escrow.receive(one<{ addr_index: number }>(k.ctx.db, "SELECT addr_index FROM deals WHERE id = ?", deal.id)!.addr_index, 5_000_000);
    k.escrow.mine(1);
    await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx);
    expect(status(deal.id)).toBe("in_progress");

    expect(await post(`/api/deals/${deal.seller_token}/delivered`)).toEqual({ status: 401, code: "unauthorized" });
    await handleDealCallback(k.ctx, { ...SELLER, data: `d:dlv:${deal.seller_token}` });
    expect(status(deal.id)).toBe("delivered");

    for (const action of ["confirm", "dispute"]) expect(await post(`/api/deals/${deal.buyer_token}/${action}`)).toEqual({ status: 401, code: "unauthorized" });
    expect(status(deal.id)).toBe("delivered");
    await handleDealCallback(k.ctx, { ...BUYER, data: `d:rcv:${deal.buyer_token}` });
    expect(status(deal.id)).toBe("verified");
  });
});

// ---------------------------------------------------------------- M2: paid AI drafts are capped
describe("AI draft caps", () => {
  async function openConversation(u = U) {
    await handleDealCommand(k.ctx, u);
    await handleConvCallback(k.ctx, { ...u, data: "n:role:seller" });
  }

  it("a conversation gets 3 drafts, then ends with a clear message", async () => {
    await openConversation();
    for (let n = 0; n < 30; n++) await handleText(k.ctx, { ...U, text: `still thinking ${n}` });
    const drafts = k.ai.prompts.filter((p) => p.kind === "deal_terms").length;
    expect(drafts).toBeGreaterThanOrEqual(3);
    expect(drafts).toBeLessThanOrEqual(6); // 3 drafts, each at most one retry
    expect(sent("777").some((m) => m.includes("in 3 tries"))).toBe(true);
    expect(sent("777").at(-1)).toContain("/deal"); // the conversation is over: plain text shows the help
  });

  it("a user gets 6 drafts an hour across conversations, kept in kv under a hash, then again after an hour", async () => {
    for (let c = 0; c < 2; c++) {
      await openConversation();
      for (let n = 0; n < 3; n++) await handleText(k.ctx, { ...U, text: `draft ${c}.${n}` });
    }
    const before = k.ai.prompts.length;
    await openConversation();
    await handleText(k.ctx, { ...U, text: "one more" });
    expect(k.ai.prompts.length).toBe(before);
    expect(sent("777").at(-1)).toContain("Too many deal drafts");
    const kv = all<{ key: string; value: string }>(k.ctx.db, "SELECT key, value FROM kv WHERE key LIKE 'aidrafts:%'");
    expect(kv).toHaveLength(1);
    expect(kv[0]!.key).not.toContain("777");
    expect(kv[0]!.value.split(",")).toHaveLength(6);

    // Another user is not affected.
    const other = { userId: "888", chatId: "888", langCode: "en" };
    await openConversation(other);
    await handleText(k.ctx, { ...other, text: "draft" });
    expect(k.ai.prompts.length).toBe(before + 1);

    k.clock.advance(3601);
    await openConversation();
    await handleText(k.ctx, { ...U, text: "next hour" });
    expect(k.ai.prompts.length).toBeGreaterThan(before + 1);
    // Stale entries are dropped: the other user's single draft is over an hour old now.
    expect(all<{ key: string }>(k.ctx.db, "SELECT key FROM kv WHERE key LIKE 'aidrafts:%'")).toHaveLength(1);
  });

  it("a server-wide AI budget (AI_MAX_CENTS_PER_HOUR) stops drafts before the AI is called, for every user", async () => {
    k = makeTestKit({ AI_MAX_CENTS_PER_HOUR: 10 });
    const T = k.clock.now();
    // Spend from the last hour, of any kind (Esep reports count too); an older run does not.
    run(k.ctx.db, "INSERT INTO ai_runs(kind, cost_cents, created_at) VALUES ('esep', 50, ?)", T - 3601);
    run(k.ctx.db, "INSERT INTO ai_runs(kind, cost_cents, created_at) VALUES ('esep', 6, ?), ('deal_terms', 3, ?)", T - 600, T - 60);
    await openConversation();
    await handleText(k.ctx, { ...U, text: "logo for 0.05 ZEC" }); // 9 ¢ spent: allowed, and this draft costs 1 ¢
    expect(k.ai.prompts).toHaveLength(1);
    const before = k.ai.prompts.length; // 10 ¢ now: the cap is reached

    const other = { userId: "888", chatId: "888", langCode: "ru" };
    await openConversation(other);
    await handleText(k.ctx, { ...other, text: "логотип за 0.05 ZEC" });
    expect(k.ai.prompts.length).toBe(before);
    expect(sent("888").at(-1)).toBe("Слишком много черновиков сделок за последний час. Попробуйте позже.");
    await handleText(k.ctx, { ...other, text: "ещё раз" }); // the conversation is over
    expect(sent("888").at(-1)).toContain("/deal");
    await handleText(k.ctx, { ...U, text: "by tomorrow" });
    expect(k.ai.prompts.length).toBe(before);
    expect(sent("777").at(-1)).toContain("Too many deal drafts");

    k.clock.advance(3600); // the spend is an hour old
    await openConversation(other);
    await handleText(k.ctx, { ...other, text: "логотип за 0.05 ZEC" });
    expect(k.ai.prompts.length).toBeGreaterThan(before);
  });
});
