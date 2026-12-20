import { beforeEach, describe, expect, it } from "vitest";
import { createPlan } from "@qaqpa/core/passes";
import { makeTestKit, type TestKit } from "@qaqpa/core/testing";
import { kvGet, kvSet, all } from "@qaqpa/core/db";
import { parsePriceKzt, slugFromTitle } from "@qaqpa/core/onboarding";
import { handleStart, handleText, handleWelcomeCallback } from "../src/bot/handlers.ts";
import { handleBotAdded, handleSetupCallback, handleSetupStart, startChannelLink } from "../src/bot/setup.ts";

let k: TestKit;
const U = { userId: "777", chatId: "777", langCode: "en" };
const CH = "-100500";
const added = (over: Partial<Parameters<typeof handleBotAdded>[1]> = {}) =>
  handleBotAdded(k.ctx, { channelId: CH, title: "Club Alpha", fromId: "777", langCode: "en", canInviteUsers: true, canRestrictMembers: true, ...over });
const lastSend = (chat = "777") => {
  const c = [...k.tg.calls].reverse().find((x) => x.op === "send" && x.chatId === chat);
  return c && c.op === "send" ? c : undefined;
};
/**
 * Setup buttons carry their prompt's card id (BOT-9): cb("s:p:1000") taps the newest "s:p:1000:<card>" button in that
 * chat, as a person would. A chat with no such button sends the bare data.
 */
const withCard = (data: string, chat: string) => {
  if (!/^s:[pt]:[^:]+$/.test(data)) return data;
  for (const c of [...k.tg.calls].reverse()) {
    if (c.op !== "send" || c.chatId !== chat || !c.buttons) continue;
    const hit = c.buttons.flat().find((b) => b.data?.startsWith(`${data}:`));
    if (hit) return hit.data!;
  }
  return data;
};
const cb = (data: string, u = U) => handleSetupCallback(k.ctx, { ...u, data: withCard(data, u.chatId) });
/** Button data without the card id. */
const bare = (buttons: { data?: string }[][] | undefined) => (buttons ?? []).flat().map((b) => b.data?.replace(/^(s:[pt]:[^:]+):[\w-]+$/, "$1"));

beforeEach(() => {
  k = makeTestKit();
  k.tg.addChat({ id: CH, title: "Club Alpha", username: null, ownerId: "777" });
});

describe("welcome", () => {
  it("/start shows the main menu and the testnet label", async () => {
    await handleStart(k.ctx, { ...U, param: "" });
    const m = lastSend()!;
    expect(m.text.toLowerCase()).toContain("testnet");
    expect(m.buttons!.flat().map((b) => b.data)).toEqual(["w:setup", "w:deal", "w:deals", "w:esep", "w:how"]);
  });

  it("the main menu opens the app when the site is https, and nothing else does", async () => {
    const base = k.ctx.cfg.PUBLIC_BASE_URL;
    (k.ctx.cfg as { PUBLIC_BASE_URL: string }).PUBLIC_BASE_URL = "https://qaqpa.example";
    try {
      await handleStart(k.ctx, { ...U, param: "" });
      expect(lastSend()!.buttons!.at(-1)).toEqual([
        { text: expect.any(String), webApp: "https://qaqpa.example/tg?open=start" },
        { text: expect.any(String), webApp: "https://qaqpa.example/tg" },
      ]);
    } finally {
      (k.ctx.cfg as { PUBLIC_BASE_URL: string }).PUBLIC_BASE_URL = base;
    }
  });

  it("the buttons open setup, the deal flow and the explanation", async () => {
    await handleWelcomeCallback(k.ctx, { ...U, data: "w:how" });
    expect(lastSend()!.text).toContain("1.");
    expect(lastSend()!.text).toContain("4.");
    expect(lastSend()!.buttons!.flat().map((b) => b.data)).toEqual(["w:setup", "w:deal"]);
    await handleWelcomeCallback(k.ctx, { ...U, data: "w:deal" });
    expect(lastSend()!.buttons!.flat().map((b) => b.data)).toEqual(["n:role:seller", "n:role:buyer"]);
    await handleWelcomeCallback(k.ctx, { ...U, data: "w:setup" });
    expect(lastSend()!.buttons![0]![0]!.url).toBe(startChannelLink(k.ctx));
  });
});

describe("creator setup", () => {
  it("builds the startchannel deep link with the rights", () => {
    expect(startChannelLink(k.ctx)).toBe("https://t.me/qaqpa_demo_bot?startchannel=setup&admin=invite_users+restrict_members+ban_users");
  });

  it("the channel owner with the rights gets the price prompt", async () => {
    await added();
    const m = lastSend()!;
    expect(m.text).toContain("Club Alpha");
    expect(bare(m.buttons)).toEqual(["s:p:1000", "s:p:2000", "s:p:5000", "s:p:other"]);
    expect(m.buttons![0]![0]!.text).toContain("1\u00a0000 ₸");
  });

  it("someone who is not the owner is refused", async () => {
    await added({ fromId: "888" });
    expect(lastSend("888")!.text).toContain("Only the channel owner");
    expect(lastSend("888")!.buttons).toBeUndefined();
  });

  it("missing rights: names the exact toggle", async () => {
    await added({ canInviteUsers: false });
    expect(lastSend()!.text).toContain("Invite Users via Link");
    expect(lastSend()!.text).not.toContain("Ban Users");
    await added({ canRestrictMembers: false });
    expect(lastSend()!.text).toContain("Ban Users");
  });

  it("price button then Monthly creates the plan and the card has the join link", async () => {
    await added();
    await cb("s:p:2000");
    expect(bare([lastSend()!.buttons![0]!])).toEqual(["s:t:m", "s:t:f"]);
    await cb("s:t:m");
    const plan = all<{ slug: string; price_tiyn: number; period_sec: number | null; grace_sec: number; max_periods: number; chat_id: string }>(k.ctx.db, "SELECT * FROM plans");
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ slug: "club-alpha", price_tiyn: 200000, period_sec: 30 * 86400, grace_sec: 2 * 86400, max_periods: 12, chat_id: CH });
    const card = lastSend()!;
    expect(card.text).toContain("https://t.me/+demoJoin");
    expect(card.text).toContain("2\u00a0000 ₸");
    expect(card.buttons!.flat().map((b) => b.data)).toEqual(["s:prev:club-alpha", `s:add:${CH}`]);
    expect(kvGet(k.ctx.db, "creator_tg_id")).toBe("777");
  });

  it("typed price: invalid re-asks, valid goes on; Forever makes a lifetime plan", async () => {
    await added();
    await cb("s:p:other");
    await handleText(k.ctx, { ...U, text: "50" });
    expect(lastSend()!.text).toContain("100");
    await handleText(k.ctx, { ...U, text: "abc" });
    expect(lastSend()!.text).toContain("100");
    await handleText(k.ctx, { ...U, text: "3 500 ₸" });
    expect(lastSend()!.text).toContain("3\u00a0500 ₸");
    await cb("s:t:f");
    expect(all(k.ctx.db, "SELECT * FROM plans")[0]).toMatchObject({ price_tiyn: 350000, period_sec: null, grace_sec: 0, max_periods: 1 });
  });

  it("a second creator is refused (button, link and bot added)", async () => {
    kvSet(k.ctx.db, "creator_tg_id", "999");
    await handleSetupStart(k.ctx, U);
    expect(lastSend()!.text).toContain("another channel owner");
    await added();
    expect(lastSend()!.text).toContain("another channel owner");
    expect(all(k.ctx.db, "SELECT * FROM plans")).toHaveLength(0);
  });

  it("adding another plan for the same channel; preview shows the subscriber text", async () => {
    await added();
    await cb("s:p:1000"); await cb("s:t:m");
    await cb(`s:add:${CH}`);
    expect(lastSend()!.buttons!.flat()).toHaveLength(4);
    await cb("s:p:5000"); await cb("s:t:f");
    const slugs = all<{ slug: string }>(k.ctx.db, "SELECT slug FROM plans ORDER BY id").map((r) => r.slug);
    expect(slugs).toEqual(["club-alpha", "club-alpha-2"]);
    await cb("s:prev:club-alpha-2");
    expect(lastSend()!.text).toContain("5\u00a0000 ₸");
    expect(lastSend()!.text).toContain("Club Alpha");
  });

  it("others cannot use the add and preview buttons; stale price buttons say it timed out", async () => {
    await added();
    await cb("s:p:1000"); await cb("s:t:m");
    await cb(`s:add:${CH}`, { userId: "888", chatId: "888", langCode: "en" });
    expect(lastSend("888")!.text).toContain("not for your account");
    await cb("s:prev:club-alpha", { userId: "888", chatId: "888", langCode: "en" });
    expect(lastSend("888")!.text).toContain("not for your account");
    await cb("s:p:1000", { userId: "888", chatId: "888", langCode: "en" });
    expect(lastSend("888")!.text).toContain("timed out");
  });
});

describe("rework regressions", () => {
  const OP = "-100999";
  const ATT = { userId: "666", chatId: "666", langCode: "en" };
  const plans = () => all<{ slug: string; chat_id: string; active: number; invite_link: string | null }>(k.ctx.db, "SELECT * FROM plans ORDER BY id");

  it("1: a forged s:add:<other channel> cannot create a plan on a channel the caller does not own", async () => {
    k.tg.addChat({ id: OP, title: "Operator VIP", username: null, ownerId: "1" });
    k.tg.addChat({ id: "-100666", title: "Attacker", username: null, ownerId: "666" });
    await createPlan(k.ctx, { slug: "insider", title: "Operator VIP", chatId: OP, priceTiyn: 2_000_000, periodSec: 30 * 86400, graceSec: 0, maxPeriods: 12 });
    await handleBotAdded(k.ctx, { channelId: "-100666", title: "Attacker", fromId: "666", langCode: "en", canInviteUsers: true, canRestrictMembers: true });
    await cb("s:p:1000", ATT); await cb("s:t:f", ATT);
    await cb(`s:add:${OP}`, ATT);
    await cb("s:p:other", ATT);
    await handleText(k.ctx, { ...ATT, text: "100" });
    await cb("s:t:f", ATT);
    expect(plans().filter((p) => p.chat_id === OP)).toHaveLength(1);
    expect(lastSend("666")!.text).toContain("Only the channel owner");
  });

  it("1: finishing is refused when the bot is no longer an admin", async () => {
    await added();
    await cb("s:p:1000");
    k.tg.chats.get(CH)!.botIsAdmin = false;
    await cb("s:t:m");
    expect(plans()).toHaveLength(0);
    expect(lastSend()!.text).toContain("Invite Users via Link");
    expect(kvGet(k.ctx.db, "creator_tg_id")).toBeNull();
  });

  it("1: CREATOR_TG_ID pins the creator", async () => {
    k = makeTestKit({ CREATOR_TG_ID: "555" });
    k.tg.addChat({ id: CH, title: "Club Alpha", username: null, ownerId: "777" });
    await handleSetupStart(k.ctx, U);
    expect(lastSend()!.text).toContain("another channel owner");
    await added();
    expect(lastSend()!.text).toContain("another channel owner");
    expect(plans()).toHaveLength(0);
  });

  it("2: a refused DM keeps the setup for 24 h and /start resumes it", async () => {
    k.tg.unreachable.add("777");
    await added();
    k.tg.unreachable.delete("777");
    k.clock.advance(5 * 3600);
    await handleSetupStart(k.ctx, U);
    expect(lastSend()!.text).toContain("Club Alpha");
    expect(bare(lastSend()!.buttons)).toContain("s:p:2000");
    await cb("s:p:1000"); await cb("s:t:m");
    expect(plans()).toHaveLength(1);
  });

  it("2: a pending setup expires after 24 h", async () => {
    k.tg.unreachable.add("777");
    await added();
    k.tg.unreachable.delete("777");
    k.clock.advance(25 * 3600);
    await handleSetupStart(k.ctx, U);
    expect(lastSend()!.text).toContain("Step 1");
  });

  it("3: decimals are refused, thousands separators are accepted", async () => {
    expect(parsePriceKzt("1500,00")).toBeNull();
    expect(parsePriceKzt("1500.50")).toBeNull();
    expect(parsePriceKzt("1 500,5")).toBeNull();
    expect(parsePriceKzt("2.500")).toBe(2500);
    expect(parsePriceKzt("1,500")).toBe(1500);
    expect(parsePriceKzt("1 000 000")).toBe(1_000_000);
    await added();
    await cb("s:p:other");
    await handleText(k.ctx, { ...U, text: "1500,00" });
    expect(lastSend()!.text).toContain("Whole tenge");
  });

  it("4: a plan without a join link is deactivated and the creator claim is rolled back", async () => {
    await added();
    await cb("s:p:1000");
    k.tg.createJoinRequestLink = async () => { throw new Error("CHAT_ADMIN_REQUIRED"); };
    await cb("s:t:m");
    expect(plans().every((p) => p.active === 0)).toBe(true);
    expect(kvGet(k.ctx.db, "creator_tg_id")).toBeNull();
    expect(lastSend()!.text).toContain("Add the bot as an admin again");
  });

  it("5: a 125-character title is cut to 120 and the plan is created", async () => {
    await added({ title: "A".repeat(125) });
    await cb("s:p:1000"); await cb("s:t:m");
    expect(plans()).toHaveLength(1);
    expect(all<{ title: string }>(k.ctx.db, "SELECT title FROM plans")[0]!.title).toHaveLength(120);
  });

  it("6a: re-enabling rights on a connected channel offers Add another plan, not a new price prompt", async () => {
    await added();
    await cb("s:p:1000"); await cb("s:t:m");
    await added({ wasAdmin: true });
    expect(lastSend()!.text).toContain("already connected");
    expect(lastSend()!.buttons!.flat().map((b) => b.data)).toEqual([`s:add:${CH}`]);
  });

  it("6b: a non-owner admin editing the bot's rights gets no message", async () => {
    const before = k.tg.calls.length;
    await added({ fromId: "888", wasAdmin: true });
    expect(k.tg.calls).toHaveLength(before);
  });
});

describe("helpers", () => {
  it("parses prices and slugs", () => {
    expect(parsePriceKzt("1 500")).toBe(1500);
    expect(parsePriceKzt("2000 тг")).toBe(2000);
    expect(parsePriceKzt("99")).toBeNull();
    expect(parsePriceKzt("1000001")).toBeNull();
    expect(parsePriceKzt("12.5x")).toBeNull();
    expect(slugFromTitle("Клуб «Қазақ» VIP!")).toBe("klub-qazaq-vip");
    expect(slugFromTitle("!!")).toBe("channel");
  });
});
