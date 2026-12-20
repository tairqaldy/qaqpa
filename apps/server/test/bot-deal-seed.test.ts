// A seed phrase in a deal's description never reaches Overpay, whichever way the description gets there.
import { beforeEach, describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "@qaqpa/core/testing";
import { all, one } from "@qaqpa/core/db";
import { AppError } from "@qaqpa/core/common";
import { BIP39_EN } from "@qaqpa/core/bip39-en";
import type { AiRequest, AiToolCall } from "@qaqpa/core/overpay";
import { handleAssistantCallback, handleConvCallback, handleDealCommand, handleText } from "../src/bot/handlers.ts";

const SELLER = { userId: "777", chatId: "777", langCode: "en" }, BUYER = { userId: "888", chatId: "888", langCode: "en" };
const WORDS = [...BIP39_EN];
const phrase = (n: number) => Array.from({ length: n }, (_, i) => WORDS[(7 + i * 89) % WORDS.length]!);
const SEED = phrase(12).join(" ");
const OK = "A logo for 0.05 ZEC by tomorrow";
const DRAFT = { kind: "service", asset_ref: null, what: "A logo", price_zec: "0.05", deliver_by: "2026-12-20T15:00:00+05:00", acceptance: "buyer_confirms", missing: [] };

let k: TestKit;
let deals: AiRequest[], chats: AiRequest[];
let answers: string[], calls: (AiToolCall | null)[];
beforeEach(() => {
  k = makeTestKit({ CREATOR_TG_ID: "100", OVERPAY_ASSISTANT_MODEL: "m" });
  deals = []; chats = []; answers = []; calls = [];
  k.ctx.ai = {
    simulated: false,
    async complete(p) {
      if (p.kind === "deal_terms") { deals.push(p as AiRequest); return { text: answers.shift() ?? JSON.stringify(DRAFT), chargedCents: 0.1, model: "m", simulated: false }; }
      chats.push(p as AiRequest);
      const c = calls.shift();
      return { text: c ? "" : "ok", chargedCents: 0.05, model: "m", simulated: false, ...(c ? { toolCalls: [c] } : {}) };
    },
    async creditCents() { return 1; },
  };
});
const last = (chat: string) => k.tg.calls.filter((c) => c.op === "send" && c.chatId === chat).at(-1) as { text: string; buttons?: { data?: string }[][] };
const button = (chat: string, prefix: string) => last(chat).buttons!.flat().find((b) => b.data?.startsWith(prefix))!.data!;
const say = (who: typeof SELLER, text: string) => handleText(k.ctx, { ...who, text });
const start = async (who: typeof SELLER, role: "seller" | "buyer") => { await handleDealCommand(k.ctx, who); await handleConvCallback(k.ctx, { ...who, data: `n:role:${role}` }); };
/** Every row of every table: a refusal must leave all of it as it was. */
const snapshot = () => JSON.stringify(all<{ name: string }>(k.ctx.db, "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").map(({ name }) => [name, all(k.ctx.db, `SELECT * FROM "${name}"`)]));

describe("a seed phrase typed for a deal", () => {
  it("is stopped for the seller and for the buyer, for 12, 18 and 24 words and any separator", async () => {
    for (const [who, role] of [[SELLER, "seller"], [BUYER, "buyer"]] as const) {
      await start(who, role);
      const before = snapshot();
      for (const n of [12, 18, 24]) for (const sep of [" ", "\n", "\r\n", ", ", "-", " / "]) for (const s of [phrase(n).join(sep), phrase(n).join(sep).toUpperCase()]) {
        await say(who, `${OK}\n${s}`);
        expect(last(who.chatId).text).toContain("none of it was sent to Overpay");
        expect(last(who.chatId).text).not.toContain(phrase(n)[3]);
      }
      expect(snapshot()).toBe(before); // no AI record, no spent attempt, no deal
    }
    expect(deals).toHaveLength(0);
  });

  it("drops the rest of the message too, and the next clean description works", async () => {
    await start(SELLER, "seller");
    await say(SELLER, `SECRETWORK ${SEED} for 0.05 ZEC`);
    await say(SELLER, OK);
    expect(deals).toHaveLength(1);
    expect(JSON.stringify(deals)).not.toContain("SECRETWORK");
    expect(button("777", "n:ok:")).toBeTruthy();
  });

  it("is stopped in the answer to a question, and the earlier words are not sent again", async () => {
    await start(SELLER, "seller");
    answers = [JSON.stringify({ ...DRAFT, price_zec: null })];
    await say(SELLER, "A logo by tomorrow");
    expect(deals).toHaveLength(1);
    await say(SELLER, SEED);
    expect(deals).toHaveLength(1);
    await say(SELLER, OK);
    expect(JSON.parse(deals[1]!.user).text).toBe(OK);
  });

  it("is stopped when its second half joins the first", async () => {
    await start(SELLER, "seller");
    answers = [JSON.stringify({ ...DRAFT, price_zec: null })];
    await say(SELLER, phrase(12).slice(0, 6).join(" ")); // six words alone are not recognised: a limit docs/privacy.md names
    await say(SELLER, phrase(12).slice(6).join(" "));
    expect(deals).toHaveLength(1);
    expect(last("777").text).toContain("seed phrase");
  });

  it("is stopped after Edit on the terms card", async () => {
    await start(SELLER, "seller");
    await say(SELLER, OK);
    await handleConvCallback(k.ctx, { ...SELLER, data: button("777", "n:edit:") });
    await say(SELLER, SEED);
    expect(deals).toHaveLength(1);
    expect(one(k.ctx.db, "SELECT id FROM deals")).toBeUndefined();
  });

  it("is stopped when the deadline has to be given again after the address", async () => {
    k.ctx.cfg.ESCROW_PAY_WINDOW_SEC = 1800; // createDeal takes 2.5 h, the card 3 h
    answers = [JSON.stringify({ ...DRAFT, deliver_by: new Date((k.clock.now() + 3 * 3600) * 1000).toISOString().slice(0, 19) + "Z" })];
    await start(SELLER, "seller");
    await say(SELLER, OK);
    k.clock.advance(29 * 60);
    await handleConvCallback(k.ctx, { ...SELLER, data: button("777", "n:ok:") });
    k.clock.advance(29 * 60);
    await say(SELLER, await k.escrow.addressAt(9001)); // the deadline is too close now: back to the description
    expect(one(k.ctx.db, "SELECT id FROM deals")).toBeUndefined();
    await say(SELLER, SEED);
    expect(last("777").text).toContain("seed phrase");
    expect(deals).toHaveLength(1);
  });

  it("is stopped the same way when Overpay is down, on every try", async () => {
    let tried = 0;
    k.ctx.ai.complete = async () => { tried++; throw new AppError("unavailable", "down"); };
    await start(SELLER, "seller");
    for (let n = 0; n < 8; n++) await say(SELLER, SEED);
    expect(tried).toBe(0);
    expect(last("777").text).toContain("seed phrase");
    await say(SELLER, OK);
    expect(tried).toBe(1);
  });

  it("goes nowhere when typed instead of an address", async () => {
    await start(SELLER, "seller");
    await say(SELLER, OK);
    await handleConvCallback(k.ctx, { ...SELLER, data: button("777", "n:ok:") });
    await say(SELLER, SEED);
    expect(deals).toHaveLength(1);
    expect(one(k.ctx.db, "SELECT id FROM deals")).toBeUndefined();
  });

  it("leaves a deal that already exists as it was", async () => {
    await start(SELLER, "seller");
    await say(SELLER, OK);
    await handleConvCallback(k.ctx, { ...SELLER, data: button("777", "n:ok:") });
    await say(SELLER, await k.escrow.addressAt(9001));
    expect(one<{ status: string }>(k.ctx.db, "SELECT status FROM deals")).toBeTruthy();
    await start(SELLER, "seller");
    const before = snapshot();
    await say(SELLER, `${OK} ${SEED}`);
    expect(snapshot()).toBe(before);
    expect(deals).toHaveLength(1);
  });
});

describe("a seed phrase on its way to a deal through the assistant", () => {
  it("is stopped when it was spread over the last three messages", async () => {
    const p = phrase(12);
    for (let n = 0; n < 3; n++) {
      calls = [n === 2 ? { name: "start_deal", args: { role: "seller" } } : null];
      await say(SELLER, p.slice(n * 4, n * 4 + 4).join(" "));
      if (n === 0) await handleAssistantCallback(k.ctx, { ...SELLER, data: "a:ok" });
    }
    expect(chats).toHaveLength(3); // four words at a time are not recognised, so the assistant's model did get them
    expect(deals).toHaveLength(0); // joined for the deal, they are
    expect(last("777").text).toContain("none of it was sent to Overpay");
    expect(one(k.ctx.db, "SELECT id FROM deals")).toBeUndefined();
  });

  it("is stopped before the assistant's model when it comes in one message", async () => {
    await say(SELLER, `I want to sell a logo ${SEED}`);
    await handleAssistantCallback(k.ctx, { ...SELLER, data: "a:ok" });
    expect(chats).toHaveLength(0);
    expect(deals).toHaveLength(0);
  });
});
