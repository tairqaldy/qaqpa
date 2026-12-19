import { describe, expect, it } from "vitest";
import { isLocalUrl, moveLocalLinksToText } from "../src/bot/telegram.ts";

describe("URL buttons Telegram would refuse", () => {
  it("knows which URLs are local", () => {
    expect(isLocalUrl("http://localhost:3100/d/abc")).toBe(true);
    expect(isLocalUrl("http://127.0.0.1:3101/")).toBe(true);
    expect(isLocalUrl("http://app.localhost/x")).toBe(true);
    expect(isLocalUrl("not a url")).toBe(true);
    expect(isLocalUrl("https://qaqpa.example/d/abc")).toBe(false);
    expect(isLocalUrl("https://t.me/qaqpa_bot?start=x")).toBe(false);
  });

  it("turns a local URL button into a text line and keeps the other buttons", () => {
    const r = moveLocalLinksToText(
      [[{ text: "Deal page", url: "http://localhost:3100/d/tok" }], [{ text: "Copy", copy: "0.02" }, { text: "Bot", url: "https://t.me/x" }]],
      "Deal created.", false);
    expect(r.body).toBe("Deal created.\n\nDeal page: http://localhost:3100/d/tok");
    expect(r.buttons).toEqual([[{ text: "Copy", copy: "0.02" }, { text: "Bot", url: "https://t.me/x" }]]);
  });

  it("does not repeat a link the text already has, and escapes & in HTML mode", () => {
    const same = moveLocalLinksToText([[{ text: "Page", url: "http://localhost:3100/p/1" }]], "Open http://localhost:3100/p/1", false);
    expect(same.body).toBe("Open http://localhost:3100/p/1");
    expect(same.buttons).toEqual([]);
    const html = moveLocalLinksToText([[{ text: "Page", url: "http://localhost:3100/p?a=1&b=2" }]], "<b>Hi</b>", true);
    expect(html.body).toBe("<b>Hi</b>\n\nPage: http://localhost:3100/p?a=1&amp;b=2");
  });
});
