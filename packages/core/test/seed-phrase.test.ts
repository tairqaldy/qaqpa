import { describe, expect, it } from "vitest";
import { BIP39_EN } from "../src/bip39-en.ts";
import { looksLikeSeedPhrase, secretKind } from "../src/seed-phrase.ts";

// Made-up phrases: every word is on the BIP-39 list, no checksum, no wallet behind them.
const WORDS = [...BIP39_EN];
const phrase = (n: number, from = 0) => Array.from({ length: n }, (_, i) => WORDS[(from + i * 89) % WORDS.length]!);

describe("seed phrases", () => {
  it("knows the whole word list", () => {
    expect(WORDS).toHaveLength(2048);
    expect([WORDS[0], WORDS[2047]]).toEqual(["abandon", "zoo"]);
  });

  for (const n of [12, 18, 24]) {
    it(`catches ${n} words in any case, spacing and separators`, () => {
      for (let from = 0; from < 2048; from += 37) {
        const p = phrase(n, from);
        const ways = [
          p.join(" "), p.join(" ").toUpperCase(), p.map((w, i) => (i % 2 ? w.toUpperCase() : w[0]!.toUpperCase() + w.slice(1))).join(" "),
          `  ${p.join("   ")}\n`, p.join("\n"), p.join("\t"), p.join("\u00A0"), p.join(", "), p.join(","), p.join("-"), p.join("_"), p.join(" / "), p.join("|"), p.join(". "),
          p.map((w, i) => `${i + 1}. ${w}`).join("\n"), p.map((w, i) => `${i + 1})${w}`).join(" "), p.map((w) => `"${w}"`).join(", "),
          p.join(" \u200B"), `My seed is: ${p.join(" ")} please keep it`, `Вот моя фраза ${p.join(" ")} что делать?`,
        ];
        for (const s of ways) expect(looksLikeSeedPhrase(s), s).toBe(true);
      }
    });
  }

  it("catches phrases holding the everyday words that got past the old filter", () => {
    for (const w of ["you", "want", "what", "have", "please", "deal"]) {
      for (let at = 0; at < 12; at++) { const p = phrase(12); p[at] = w; expect(looksLikeSeedPhrase(p.join(" ")), `${w} at ${at}`).toBe(true); }
    }
  });

  it("catches a phrase with one mistyped word", () => {
    for (let at = 0; at < 12; at++) { const p = phrase(12); p[at] = "abandom"; expect(looksLikeSeedPhrase(p.join(" "))).toBe(true); }
  });

  it("lets ordinary messages through", () => {
    for (const s of [
      "I want to sell my design channel for five hundred tenge before next Friday evening please help me",
      "Please help me open deal 12 and tell me what I have to do next because the buyer already paid yesterday",
      "What deals do I have? I want to know the price, the deadline and the status of each one, please.",
      "I sell logo design, banner design, video edit, photo edit, music, voice and web site work for 0.05 ZEC, done by Friday",
      "Can you show me my pass, how many days are left and how I can renew it for another month",
      "privet hochu prodat kanal skolko stoit dizayn logotipa mozhno segodnya zavtra poluchit dengi spasibo",
      "Сколько я заработал в этом месяце и какой налог надо отложить до февраля",
      "Менің мәмілелерім бар ма және салыққа қанша бөлуім керек",
      phrase(8).join(" "), "", "   ", "12 18 24",
    ]) expect(looksLikeSeedPhrase(s), s).toBe(false);
  });
});

describe("private keys and tokens", () => {
  // Made-up values of the right shape: none of them is a real key.
  const b58 = (n: number, first: string) => first + "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ123456789".repeat(4).slice(0, n - 1);
  const keys = [
    `secret-extended-key-test1${"q".repeat(60)}`, `my key SECRET-EXTENDED-KEY-MAIN1${"x".repeat(40)} ok?`,
    `SK${b58(51, "a")}`, b58(52, "K"), b58(51, "5"), b58(52, "c"), `xprv${b58(107, "9")}`,
    "-----BEGIN EC PRIVATE KEY-----\nMHcCAQEE", `sk-proj-${"Ab3_".repeat(10)}`, `token 123456789:AA${"h".repeat(33)}`,
    `ghp_${"a1".repeat(18)}`, "AKIAABCDEFGHIJKLMNOP",
  ];
  for (const k of keys) it(`stops ${k.slice(0, 24)}…`, () => expect(secretKind(k)).toBe("key"));

  it("lets addresses, transaction IDs, viewing keys and ordinary words through", () => {
    const fine = [
      `utest1${"q".repeat(100)}`, "tmLSYQ5f2CkfQBZTq6Rxc2mL9hoHkJWkGjW", "a5b5bb6cbdd8d1455759cb8d7c5ef78a10af800fea5c30e9b9e71a761439fc8c",
      `uviewtest1${"q".repeat(80)}`, "I want to sell a logo for 0.5 ZEC by Friday", "desk-lamp and task-runner",
      "Price 1.25, deadline 2026-12-24, ask me in @omodotori",
    ];
    for (const s of fine) expect(secretKind(s), s).toBe(null);
  });

  it("names a seed phrase first", () => {
    expect(secretKind(`${phrase(12).join(" ")} sk-proj-${"Ab3_".repeat(10)}`)).toBe("seed");
  });
});
