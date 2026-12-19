import { describe, expect, it } from "vitest";
import { isRefusedButtonUrl, moveLocalLinksToText } from "../src/bot/telegram.ts";

describe("URL buttons Telegram would refuse", () => {
  it("knows which URLs are local", () => {
    expect(isRefusedButtonUrl("http://localhost:3100/d/abc")).toBe(true);
    expect(isRefusedButtonUrl("http://127.0.0.1:3101/")).toBe(true);
    expect(isRefusedButtonUrl("http://app.localhost/x")).toBe(true);
    expect(isRefusedButtonUrl("not a url")).toBe(true);
    expect(isRefusedButtonUrl("https://qaqpa.example/d/abc")).toBe(false);
    expect(isRefusedButtonUrl("https://t.me/qaqpa_bot?start=x")).toBe(false);
  });

  it("refuses plain http even on a public host", () => {
    expect(isRefusedButtonUrl("http://qaqpa.example/d/abc")).toBe(true);
    expect(isRefusedButtonUrl("http://t.me/qaqpa_bot")).toBe(true);
    expect(isRefusedButtonUrl("ftp://qaqpa.example/x")).toBe(true);
  });

  it("refuses bare host names without a dot, with or without https", () => {
    expect(isRefusedButtonUrl("http://homeserver:3100/d/abc")).toBe(true);
    expect(isRefusedButtonUrl("https://homeserver/d/abc")).toBe(true);
    expect(isRefusedButtonUrl("https://localhost./x")).toBe(true);
  });

  it("refuses RFC 1918 addresses", () => {
    for (const h of ["10.0.0.5", "172.16.0.1", "172.31.255.254", "192.168.1.20"]) {
      expect(isRefusedButtonUrl(`https://${h}/d/abc`)).toBe(true);
    }
    expect(isRefusedButtonUrl("https://172.15.0.1/x")).toBe(false);
    expect(isRefusedButtonUrl("https://172.32.0.1/x")).toBe(false);
  });

  it("refuses 100.64/10 (CGNAT, Tailscale) and nothing around it", () => {
    expect(isRefusedButtonUrl("http://100.64.1.2:3100/d/abc")).toBe(true);
    expect(isRefusedButtonUrl("https://100.64.1.2/d/abc")).toBe(true);
    expect(isRefusedButtonUrl("https://100.127.255.1/x")).toBe(true);
    expect(isRefusedButtonUrl("https://100.63.0.1/x")).toBe(false);
    expect(isRefusedButtonUrl("https://100.128.0.1/x")).toBe(false);
  });

  it("refuses link-local, unspecified, multicast and IPv6 literals", () => {
    expect(isRefusedButtonUrl("https://169.254.1.1/x")).toBe(true);
    expect(isRefusedButtonUrl("https://0.0.0.0/x")).toBe(true);
    expect(isRefusedButtonUrl("https://224.0.0.1/x")).toBe(true);
    expect(isRefusedButtonUrl("https://[::1]/x")).toBe(true);
    expect(isRefusedButtonUrl("https://[fe80::1]/x")).toBe(true);
    expect(isRefusedButtonUrl("https://[fd7a:115c:a1e0::1]/x")).toBe(true);
    expect(isRefusedButtonUrl("https://0x7f.1/x")).toBe(true); // URL normalises it to 127.0.0.1
  });

  it("refuses .local, .internal and other private names", () => {
    expect(isRefusedButtonUrl("https://homeserver.local/x")).toBe(true);
    expect(isRefusedButtonUrl("https://qaqpa.internal/x")).toBe(true);
    expect(isRefusedButtonUrl("https://box.lan/x")).toBe(true);
    expect(isRefusedButtonUrl("https://box.home.arpa/x")).toBe(true);
  });

  it("allows .ts.net only with https", () => {
    expect(isRefusedButtonUrl("https://homeserver.tail1234.ts.net/d/abc")).toBe(false);
    expect(isRefusedButtonUrl("http://homeserver.tail1234.ts.net/d/abc")).toBe(true);
  });

  it("allows https on a public IPv4 address", () => {
    expect(isRefusedButtonUrl("https://8.8.8.8/x")).toBe(false);
  });

  it("turns a Tailscale or http button into a text line, same as localhost", () => {
    const r = moveLocalLinksToText(
      [[{ text: "Deal page", url: "http://homeserver:3100/d/tok" }], [{ text: "Pass", url: "http://100.64.1.2:3100/p/1" }], [{ text: "Bot", url: "https://t.me/x" }]],
      "Deal created.", false);
    expect(r.body).toBe("Deal created.\n\nDeal page: http://homeserver:3100/d/tok\nPass: http://100.64.1.2:3100/p/1");
    expect(r.buttons).toEqual([[{ text: "Bot", url: "https://t.me/x" }]]);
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

  it("in HTML mode finds the escaped link already in the text and escapes the label", () => {
    const url = "http://localhost:3100/p?a=1&b=2";
    const there = moveLocalLinksToText([[{ text: "Page", url }]], 'Open <a href="http://localhost:3100/p?a=1&amp;b=2">it</a>', true);
    expect(there.body).toBe('Open <a href="http://localhost:3100/p?a=1&amp;b=2">it</a>');
    expect(there.buttons).toEqual([]);
    const label = moveLocalLinksToText([[{ text: "Deal <A&B>", url }]], "<b>Hi</b>", true);
    expect(label.body).toBe("<b>Hi</b>\n\nDeal &lt;A&amp;B&gt;: http://localhost:3100/p?a=1&amp;b=2");
    const plain = moveLocalLinksToText([[{ text: "Deal <A&B>", url }]], "Hi", false);
    expect(plain.body).toBe(`Hi\n\nDeal <A&B>: ${url}`);
  });
});
