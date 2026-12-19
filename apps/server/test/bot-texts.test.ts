import { describe, expect, it } from "vitest";
import { TEXTS, t, fmtDateTime, type TextKey } from "@qaqpa/core/texts";

const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort().join(",");

describe("texts", () => {
  it("every key exists in RU and EN with the same placeholders", () => {
    const ru = Object.keys(TEXTS.ru) as TextKey[];
    expect(Object.keys(TEXTS.en).sort()).toEqual([...ru].sort());
    for (const k of ru) {
      expect(TEXTS.ru[k].length, k).toBeGreaterThan(0);
      expect(TEXTS.en[k].length, k).toBeGreaterThan(0);
      expect(ph(TEXTS.en[k]), k).toBe(ph(TEXTS.ru[k]));
    }
  });

  it("has the required keys", () => {
    for (const k of ["pass.join_dm", "pass.welcome", "pass.welcome_lifetime", "pass.renewed", "pass.partial", "pass.reminder", "pass.grace", "pass.removed", "pass.bind_active", "pass.bind_pending", "start.help", "deal.ask_role", "deal.ask_text", "deal.terms_card", "deal.missing", "deal.ask_address", "deal.refund_address_why", "deal.created_share", "deal.accept_prompt", "deal.accepted", "deal.declined", "deal.payment_seen", "deal.funded_seller_channel", "deal.funded_seller_service", "deal.funded_buyer", "deal.transfer_steps", "deal.remove_old_owner_hint", "deal.owner_confirmed", "deal.delivered_prompt", "deal.released", "deal.refunded", "deal.expired", "deal.cancelled", "deal.custody_warning", "deal.rate_limited", "errors.generic"]) {
      expect(k in TEXTS.ru, k).toBe(true);
    }
  });

  it("avoids forbidden claims", () => {
    const all = [...Object.values(TEXTS.en), ...Object.values(TEXTS.ru)].join("\n").toLowerCase();
    for (const w of ["anonymous", "untraceable", "trustless", "guaranteed", "анонимн", "неотслеживаем", "гарантирован"]) expect(all).not.toContain(w);
  });

  it("fills placeholders and formats Almaty time", () => {
    expect(t("en", "deal.expired", { id: 7 })).toContain("no. 7");
    expect(t("kk", "deal.expired", { id: 7 })).toContain("№7");
    expect(fmtDateTime(1797674400)).toBe("19.12.2026 15:00");
  });
});
