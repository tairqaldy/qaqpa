import { describe, expect, it } from "vitest";
import { isBotLink, tgLinkLabel } from "./use-telegram";

describe("the demo toast's links", () => {
  it("covers the bot, channels and invites, not Telegram's share page", () => {
    expect(isBotLink("https://t.me/qaqpa_demo_bot?start=p_abc")).toBe(true);
    expect(isBotLink("https://t.me/+demoInvite1")).toBe(true);
    expect(isBotLink("https://t.me/shareholder_bot")).toBe(true);
    expect(isBotLink("https://t.me/share/url?url=https%3A%2F%2Fexample.com&text=x")).toBe(false);
    expect(isBotLink("https://t.me/share")).toBe(false);
    expect(isBotLink("https://example.com/t.me/x")).toBe(false);
  });

  it("names a link without its start parameter", () => {
    expect(tgLinkLabel("https://t.me/qaqpa_demo_bot?start=d_secret")).toBe("t.me/qaqpa_demo_bot");
  });
});
