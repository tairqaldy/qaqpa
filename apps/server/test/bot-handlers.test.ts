// Handler tests. Tests marked [core] call passes.ts / deals.ts / terms.ts and may fail with "not implemented" until those land.
import { beforeEach, describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "@qaqpa/core/testing";
import { one, run } from "@qaqpa/core/db";
import { handleConvCallback, handleDealCallback, handleDealCommand, handleJoinRequest, handlePassCallback, handleStart, handleText } from "../src/bot/handlers.ts";

let k: TestKit;
const T0 = 1797674400;
const U = { userId: "777", chatId: "777", langCode: "en" };

function seedPlan(slug = "club", chat = "-100500", link: string | null = null) {
  run(k.ctx.db, "INSERT INTO plans(slug, title, chat_id, invite_link, price_tiyn, grace_sec, created_at) VALUES (?, 'Club', ?, ?, 500000, 0, ?)", slug, chat, link, T0);
}
const sent = (id: string) => k.tg.sentTo(id);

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
    await handleConvCallback(k.ctx, { ...U, data: "n:ok" });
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
