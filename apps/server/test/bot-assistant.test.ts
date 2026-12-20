// People use the bot by talking to it: a scripted model picks a tool, the bot's own screens do the rest.
import { beforeEach, describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "@qaqpa/core/testing";
import { one, run } from "@qaqpa/core/db";
import { AppError } from "@qaqpa/core/common";
import type { AiRequest, AiToolCall } from "@qaqpa/core/overpay";
import { ASSISTANT_PER_HOUR } from "../src/bot/assistant.ts";
import { handleAssistantCallback, handleCancel, handleConvCallback, handleDealCommand, handleText as rawText } from "../src/bot/handlers.ts";

let k: TestKit;
let seen: AiRequest[];
let steps: { text?: string; calls?: AiToolCall[] }[];
const SELLER = { userId: "777", chatId: "777", langCode: "ru" }, BUYER = { userId: "888", chatId: "888", langCode: "ru" };
const DRAFT = JSON.stringify({ kind: "service", asset_ref: null, what: "Логотип", price_zec: "0.05", deliver_by: "2026-12-20T15:00:00+05:00", acceptance: "buyer_confirms", missing: [] });
const last = (chat: string) => k.tg.calls.filter((c) => c.op === "send" && c.chatId === chat).at(-1) as { text: string; buttons?: { text: string; url?: string; data?: string }[][] };
/** A message from someone who has already agreed, or agrees now: most tests are about what comes after that. */
async function handleText(ctx: TestKit["ctx"], i: Parameters<typeof rawText>[1]): Promise<void> {
  await rawText(ctx, i);
  if (last(i.chatId)?.buttons?.flat().some((b) => b.data === "a:ok")) await handleAssistantCallback(ctx, { ...i, data: "a:ok" });
}
const tool = (name: string, args = {}) => ({ calls: [{ name, args }] });

beforeEach(() => {
  k = makeTestKit({ CREATOR_TG_ID: "100", OVERPAY_ASSISTANT_MODEL: "~anthropic/claude-haiku-latest" });
  seen = []; steps = [];
  k.ctx.ai = {
    simulated: false,
    async complete(p) {
      if (p.kind === "deal_terms") return { text: DRAFT, chargedCents: 0.1, model: "m", simulated: false };
      seen.push(p as AiRequest);
      const s = steps.shift() ?? {};
      return { text: s.text ?? "", chargedCents: 0.05, model: "m", simulated: false, ...(s.calls ? { toolCalls: s.calls } : {}) };
    },
    async creditCents() { return 1; },
  };
});

describe("before anything goes to the model", () => {
  it("holds the first message, says where it would go, and sends it only after the tap", async () => {
    steps = [{ text: "Здравствуйте!" }];
    await rawText(k.ctx, { ...SELLER, text: "привет" });
    expect(seen).toHaveLength(0);
    expect(last("777").text).toContain("ещё не отправлено");
    expect(last("777").text).toContain("Overpay");
    expect(last("777").buttons!.flat().map((b) => b.data ?? b.url)).toEqual(["a:ok", "a:no", expect.stringContaining("/privacy?lang=ru")]);
    await handleAssistantCallback(k.ctx, { ...SELLER, data: "a:ok" });
    expect(seen).toHaveLength(1);
    expect(seen[0]!.user).toContain("привет");
    expect(last("777").text).toBe("Здравствуйте!");
  });

  it("names OpenAI when OpenAI answers, in all three languages", async () => {
    k.ctx.assistantAi = k.ctx.ai;
    for (const [langCode, words] of [["ru", "последние 8) в OpenAI"], ["en", "the last 8) to OpenAI"], ["kk", "мына жаққа береді: OpenAI"]] as const) {
      await rawText(k.ctx, { ...SELLER, langCode, text: "hello" });
      expect(last("777").text).toContain(words);
    }
    expect(seen).toHaveLength(0);
  });

  it("sends nothing on a refusal, on silence or on a second tap", async () => {
    await rawText(k.ctx, { ...SELLER, text: "секрет один" });
    await handleAssistantCallback(k.ctx, { ...SELLER, data: "a:no" });
    expect(last("777").text).toContain("не отправлено ИИ");
    await handleAssistantCallback(k.ctx, { ...SELLER, data: "a:ok" }); // an old button
    await rawText(k.ctx, { ...SELLER, text: "секрет два" });
    k.clock.advance(31 * 60);
    await handleAssistantCallback(k.ctx, { ...SELLER, data: "a:ok" }); // too late: the held message is gone
    expect(seen).toHaveLength(0);
  });

  it("sends only the newest held message, and one person's tap does not speak for another", async () => {
    steps = [{ text: "ok" }];
    await rawText(k.ctx, { ...SELLER, text: "первое" });
    await rawText(k.ctx, { ...SELLER, text: "второе" });
    await rawText(k.ctx, { ...BUYER, text: "чужое" });
    await handleAssistantCallback(k.ctx, { ...SELLER, data: "a:ok" });
    expect(seen).toHaveLength(1);
    expect(JSON.stringify(seen)).toContain("второе");
    expect(JSON.stringify(seen)).not.toMatch(/первое|чужое/);
  });

  it("asks again a day later, and /cancel drops a held message", async () => {
    steps = [{ text: "a" }];
    await handleText(k.ctx, { ...SELLER, text: "раз" });
    k.clock.advance(24 * 3600 + 1);
    await rawText(k.ctx, { ...SELLER, text: "два" });
    expect(seen).toHaveLength(1);
    await handleCancel(k.ctx, SELLER);
    await handleAssistantCallback(k.ctx, { ...SELLER, data: "a:ok" });
    expect(seen).toHaveLength(1);
  });

  it("an old button does not break into a deal being written", async () => {
    await rawText(k.ctx, { ...SELLER, text: "привет" });
    await handleDealCommand(k.ctx, SELLER);
    await handleConvCallback(k.ctx, { ...SELLER, data: "n:role:seller" });
    await handleAssistantCallback(k.ctx, { ...SELLER, data: "a:ok" });
    expect(seen).toHaveLength(0);
  });

  it("stops a seed phrase before the question, and for someone who has agreed", async () => {
    const seed = "abandon ability able about above absent you abstract absurd abuse access accident";
    await rawText(k.ctx, { ...SELLER, text: seed });
    expect(last("777").text).toContain("seed-фразу");
    await handleAssistantCallback(k.ctx, { ...SELLER, data: "a:ok" });
    expect(seen).toHaveLength(0);
    steps = [{ text: "ok" }];
    await handleText(k.ctx, { ...SELLER, text: "привет" });
    await rawText(k.ctx, { ...SELLER, text: seed.toUpperCase().replace(/ /g, ", ") });
    expect(seen).toHaveLength(1);
  });
});

describe("the assistant in the chat", () => {
  it("asks once, then just talks, remembering the turns", async () => {
    steps = [{ text: "Здравствуйте!" }, { text: "Да." }];
    await handleText(k.ctx, { ...SELLER, text: "привет" });
    await handleText(k.ctx, { ...SELLER, text: "ты помнишь?" });
    const sent = k.tg.sentTo("777");
    expect(sent.filter((x) => x.includes("OpenAI") || x.includes("Overpay"))).toHaveLength(1);
    expect(sent.slice(1)).toEqual(["Здравствуйте!", "Да."]);
    expect(seen[1]!.history).toEqual([{ role: "user", content: "привет" }, { role: "assistant", content: "Здравствуйте!" }]);
  });

  it("makes a deal from plain words: terms card, address, the other side, its buttons", async () => {
    steps = [tool("start_deal", { role: "seller" })];
    await handleText(k.ctx, { ...SELLER, text: "Хочу продать логотип за 0.05 ZEC до завтра" });
    const ok = last("777").buttons!.flat().find((b) => b.data?.startsWith("n:ok:"))!;
    expect(one(k.ctx.db, "SELECT id FROM deals")).toBeUndefined(); // nothing exists until the person confirms
    await handleConvCallback(k.ctx, { ...SELLER, data: ok.data! });
    await handleText(k.ctx, { ...SELLER, text: await k.escrow.addressAt(9001) });
    expect(seen).toHaveLength(1); // the address went to the deal, not to the model
    const d = one<{ id: number; seller_token: string }>(k.ctx.db, "SELECT * FROM deals")!;
    steps = [tool("open_deal", { id: d.id })];
    await handleText(k.ctx, { ...SELLER, text: "покажи мою сделку" });
    expect(last("777").text).toContain(`Kepil №${d.id}`);
    expect(last("777").buttons!.flat().map((b) => b.data)).toContain(`d:dec:${d.seller_token}`);
    // Someone else asking for the same number learns nothing.
    steps = [tool("open_deal", { id: d.id })];
    await handleText(k.ctx, { ...BUYER, text: `открой сделку ${d.id}` });
    expect(last("888").text).not.toContain("Логотип");
    expect(last("888").buttons).toBeUndefined();
  });

  it("asks for the side when the model does not know it", async () => {
    steps = [tool("start_deal", { role: "unknown" })];
    await handleText(k.ctx, { ...SELLER, text: "нужна сделка" });
    expect(last("777").buttons!.flat().map((b) => b.data)).toEqual(["n:role:seller", "n:role:buyer"]);
  });

  it("gives the tax sheet to the channel owner from code, and the public offer to others", async () => {
    const now = k.clock.now();
    run(k.ctx.db, "INSERT INTO plans(slug, title, chat_id, price_tiyn, grace_sec, created_at) VALUES ('club', 'Club', '-1', 500000, 0, ?)", now);
    run(k.ctx.db, "INSERT INTO passes(plan_id, addr_index, address, token, status, created_at, updated_at) VALUES (1, 1001, 'u', 'tok', 'active', ?, ?)", now, now);
    run(k.ctx.db, `INSERT INTO receipts(wallet, txid, vout, pass_id, zat, confirmations, seen_at, mined_at, value_tiyn, zec_usd_micros, usd_kzt_micros, rate_date, rate_stale, applied, simulated)
      VALUES ('watch', 'tx', 0, 1, 1000, 3, ?, ?, 10000000, 1, 1, '2026-12-19', 0, 1, 0)`, now, now);
    steps = [tool("tax_sheet", { half: "current" })];
    await handleText(k.ctx, { userId: "100", chatId: "100", langCode: "ru", text: "какой у меня налог?" });
    const sheet = last("100").text.replace(/[\u00A0\u202F]/g, " ");
    expect(sheet).toContain("001 Доход: 100 000 ₸");
    expect(sheet).toContain("004 Налог (4%): 4 000 ₸");
    expect(sheet).toContain("Сдать до 15.02.2027, заплатить до 25.02.2027.");
    steps = [tool("tax_sheet", { half: "current" })];
    await handleText(k.ctx, { ...SELLER, text: "какой у меня налог?" });
    expect(last("777").text).toContain("/esep?lang=ru");
  });

  it("never sends a seed phrase to the model", async () => {
    await handleText(k.ctx, { ...SELLER, text: "abandon ability able about above absent absorb abstract absurd abuse access accident" });
    expect(seen).toHaveLength(0);
    expect(last("777").text).toContain("seed-фразу");
  });

  it("falls back to the commands when the model fails, and stops at the hourly limit", async () => {
    k.ctx.ai.complete = async () => { throw new AppError("unavailable", "AI request did not complete"); };
    const before = k.tg.sentTo("777").length;
    await handleText(k.ctx, { ...SELLER, text: "привет" });
    await handleText(k.ctx, { ...SELLER, text: "привет" });
    const replies = k.tg.sentTo("777").slice(before).map((m: any) => m.text ?? m);
    expect(replies).toHaveLength(3);   // the question before the first message, then one reply per message: the question is not repeated
    expect(replies[0]).toContain("ещё не отправлено");
    for (const r of replies.slice(1)) expect(r).toContain("Ассистент сейчас не отвечает");
    for (let n = 1; n < ASSISTANT_PER_HOUR; n++) { steps = [{ text: "ok" }]; await handleText(k.ctx, { ...SELLER, text: "ещё" }); }
    await handleText(k.ctx, { ...SELLER, text: "ещё" });
    expect(last("777").text).toContain("/help");
  });

  it("/cancel forgets the conversation", async () => {
    steps = [{ text: "a" }, { text: "b" }];
    await handleText(k.ctx, { ...SELLER, text: "первое" });
    await handleCancel(k.ctx, SELLER);
    await handleText(k.ctx, { ...SELLER, text: "второе" });
    expect(seen[1]!.history).toEqual([]);
  });

  it("shows the help text instead when there is no model or it is switched off", async () => {
    k.ctx.cfg.OVERPAY_ASSISTANT_MODEL = "off";
    await handleText(k.ctx, { ...SELLER, text: "привет" });
    expect(seen).toHaveLength(0);
    expect(last("777").text).toContain("/deal");
  });
});
