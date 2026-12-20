import { describe, expect, it } from "vitest";
import { mockApi, sampleText } from "./mock";

describe("the sample in the reader's language", () => {
  it("translates the sample's own words and keeps anything else", () => {
    expect(sampleText("Forever", "ru")).toBe("Навсегда");
    expect(sampleText("Forever", "en")).toBe("Forever");
    expect(sampleText("Insider KZ", "kk")).toBe("Insider KZ");
    expect(sampleText(null, "kk")).toBeNull();
  });

  it("answers deals, passes and the creator's plans in RU and KK", () => {
    const ru = mockApi("subscriber", "ru");
    const deal = ru.deal(8);
    expect(deal.terms.what).toMatch(/^Логотип/);
    expect(deal.timeline.find((e) => e.type === "delivered")?.note).toBe("Файлы отправлены в чат с ботом");
    expect(ru.deals().every((d) => !/[A-Za-z]{4,}\s[a-z]{3,}/.test(d.what.replace(/@\w+/g, "")))).toBe(true);
    expect(ru.pass(1061).plan.title).toBe("Навсегда");
    expect(ru.passes().find((p) => p.number === 1061)?.planTitle).toBe("Навсегда");

    // A deal row truncates at 320 px: the two @demo_channel deals differ in their first word.
    const kkDeals = mockApi("subscriber", "kk");
    expect(kkDeals.deal(8).terms.what).toMatch(/^Логотип: /);
    expect(kkDeals.deal(9).terms.what).toMatch(/^Арна: /);

    const kk = mockApi("creator", "kk").creator();
    expect(kk.plans.map((p) => p.title)).toEqual(["Insider KZ", "Мәңгілік"]);
    expect(kk.recent.some((r) => r.plan === "Forever")).toBe(false);
  });

  it("keeps the store in English", () => {
    mockApi("subscriber", "kk").deal(9);
    expect(mockApi("subscriber", "en").deal(9).terms.what).toMatch(/^Channel @demo_channel/);
  });
});

describe("the busy sample account (?mock=busy)", () => {
  it("has more passes and deals than one page, each with its own number", () => {
    const api = mockApi("busy", "en");
    const deals = api.deals();
    const passes = api.passes();
    expect(deals.length).toBeGreaterThan(8);
    expect(passes.length).toBeGreaterThan(4);
    expect(new Set(deals.map((d) => d.id)).size).toBe(deals.length);
    expect(new Set(passes.map((p) => p.number)).size).toBe(passes.length);
    expect(api.deal(deals[deals.length - 1]!.id).id).toBe(deals[deals.length - 1]!.id);
  });
});
