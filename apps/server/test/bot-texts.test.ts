import { describe, expect, it } from "vitest";
import { TEXTS, t, fmtDateTime, type Lang, type TextKey } from "@qaqpa/core/texts";

const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort().join(",");
const LANGS: Lang[] = ["ru", "en", "kk"];

describe("texts", () => {
  it("every key exists in RU, EN and KK with the same placeholders", () => {
    const ru = Object.keys(TEXTS.ru) as TextKey[];
    for (const lang of LANGS) {
      expect(Object.keys(TEXTS[lang]).sort(), lang).toEqual([...ru].sort());
      for (const k of ru) {
        expect(TEXTS[lang][k].trim().length, `${lang} ${k}`).toBeGreaterThan(0);
        expect(ph(TEXTS[lang][k]), `${lang} ${k}`).toBe(ph(TEXTS.ru[k]));
      }
    }
  });

  it("has the required keys", () => {
    for (const k of ["pass.join_dm", "pass.join_dm_period", "setup.period.other", "pass.welcome", "pass.welcome_lifetime", "pass.renewed", "pass.partial", "pass.reminder", "pass.grace", "pass.removed", "pass.bind_active", "pass.bind_pending", "pass.new_to_zcash", "start.help", "deal.ask_role", "deal.ask_text", "deal.terms_card", "deal.missing", "deal.ask_address", "deal.refund_address_why", "deal.created_share", "deal.accept_prompt", "deal.accepted", "deal.declined", "deal.payment_seen", "deal.funded_seller_channel", "deal.funded_seller_service", "deal.funded_buyer", "deal.transfer_steps", "deal.remove_old_owner_hint", "deal.seller_still_admin", "deal.owner_confirmed", "deal.delivered_prompt", "deal.released", "deal.refunded", "deal.expired", "deal.cancelled", "deal.custody_warning", "deal.rate_limited", "errors.generic"]) {
      expect(k in TEXTS.ru, k).toBe(true);
    }
  });

  it("avoids forbidden claims, AI filler and the old \"safe deal\" wording", () => {
    const all = LANGS.flatMap((l) => Object.values(TEXTS[l])).join("\n").toLowerCase();
    for (const w of ["anonymous", "untraceable", "trustless", "guaranteed", "seamless", "unlock", "empower", "leverage",
      "robust", "elevate", "game-changer", "game changer", "safe deal", "secure deal",
      "анонимн", "неотслеживаем", "гарантирован", "анонимд", "кепілдендір", "қауіпсіз мәміле"]) expect(all, w).not.toContain(w);
    expect(all).not.toMatch(/безопасн\S* сделк/); // "для безопасности" (a link changed for security) stays allowed
    expect(all).not.toContain("—");
  });

  it("calls Kepil custodial; names only testnet wallets in testnet copy, and Zashi only as Zodl (formerly Zashi)", () => {
    expect(TEXTS.en["deal.custody_warning"]).toContain("custodial");
    expect(TEXTS.ru["deal.custody_warning"]).toContain("кастодиальный");
    expect(TEXTS.kk["deal.custody_warning"]).toContain("кастодиалды");
    for (const lang of LANGS) {
      // Zodl is mainnet only (apps/web/lib/i18n/start.ts); pay_in_chat runs on testnet with testnet_note under it.
      expect(TEXTS[lang]["pass.pay_in_chat"], lang).not.toMatch(/Zodl|Zashi/);
      expect(TEXTS[lang]["pass.testnet_note"], lang).toContain("Zingo");
      expect(TEXTS[lang]["pass.testnet_note"], lang).not.toMatch(/Zodl|Zashi/);
    }
    for (const lang of LANGS) {
      for (const [k, v] of Object.entries(TEXTS[lang])) {
        if (v.includes("Zashi")) expect(v, `${lang} ${k}`).toMatch(/Zodl \((formerly|бывший|бұрынғы) Zashi\)/);
      }
    }
  });

  it("states block timing as docs/zcash.md does: one confirmation, usually the next block, ~75 s on average", () => {
    expect(TEXTS.en["pass.seen"]).toContain("one confirmation, usually the next block: about 75 seconds on average.");
    expect(TEXTS.en["deal.payment_seen"]).toContain("one confirmation, usually the next block: about 75 seconds on average.");
    for (const k of ["pass.seen", "deal.payment_seen"] as const) {
      expect(TEXTS.ru[k], k).toContain("обычно это следующий блок: в среднем около 75 секунд");
      expect(TEXTS.kk[k], k).toContain("әдетте бұл келесі блок: орта есеппен 75 секунд");
      for (const lang of LANGS) {
        // the same text runs on mainnet: no testnet speed claim, no "that is" (a block is not certain), no "about a minute"
        expect(TEXTS[lang][k], `${lang} ${k}`).not.toMatch(/testnet|тестов|тестілік|that is|то есть|яғни|about a minute|около минуты|шамамен/);
      }
    }
  });

  it("keeps the period in the join message variant, with a fallback for plans that are neither monthly nor lifetime", () => {
    for (const lang of LANGS) expect(TEXTS[lang]["pass.join_dm_period"], lang).toContain("{period}");
    expect(t("en", "pass.join_dm_period", { title: "Gold", price: "3500 ₸", period: t("en", "setup.period.monthly") }))
      .toMatch(/^Access to "Gold": 3500 ₸ per month\. /);
    expect(t("ru", "pass.join_dm_period", { title: "Gold", price: "3500 ₸", period: t("ru", "setup.period.other") }))
      .toMatch(/^Доступ в «Gold»: 3500 ₸ за период\. /);
    expect(t("kk", "pass.join_dm_period", { title: "Gold", price: "3500 ₸", period: t("kk", "setup.period.lifetime") }))
      .toMatch(/^«Gold» арнасына кіру: 3500 ₸ бір рет, мерзімсіз\. /);
  });

  it("puts the /start guide link in text", () => {
    expect(t("en", "pass.new_to_zcash", { startLink: "http://localhost:3100/start" })).toBe("New to Zcash? A step-by-step guide with free test coins: http://localhost:3100/start");
    expect(t("kk", "pass.new_to_zcash", { startLink: "https://x.test/start" })).toContain("https://x.test/start");
  });

  it("fills placeholders and formats Almaty time", () => {
    expect(t("en", "deal.expired", { id: 7 })).toContain("no. 7");
    expect(t("ru", "deal.expired", { id: 7 })).toContain("№7");
    expect(t("kk", "deal.expired", { id: 7 })).toContain("№7");
    expect(t("kk", "deal.expired", { id: 7 })).not.toBe(t("ru", "deal.expired", { id: 7 }));
    expect(fmtDateTime(1797674400)).toBe("19.12.2026 15:00");
  });
});
