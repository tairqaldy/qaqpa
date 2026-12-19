// G24: a payer whose pass was paid from a transparent address hears it once, in the bot (outbox kind pass_transparent).
import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import { createPass, createPlan, getPassDTO, settlePasses } from "../src/passes.ts";
import { pollWallet } from "../src/receipts.ts";
import { all } from "../src/db.ts";
import { TEXTS } from "../src/texts.ts";

const DAY = 86400;
const plan = { slug: "insider", title: "Insider", chatId: "-1001", priceTiyn: 200_000, periodSec: 30 * DAY, graceSec: 0, maxPeriods: 3 };
const warnings = (k: TestKit) => all<{ payload: string }>(k.ctx.db, "SELECT payload FROM outbox WHERE kind = 'pass_transparent'").map((r) => JSON.parse(r.payload));

async function world() {
  const k = makeTestKit();
  await createPlan(k.ctx, plan);
  return k;
}

describe("transparent-funded pass: the payer's warning", () => {
  it("queues one warning for the pass, none for a shielded payment", async () => {
    const k = await world();
    const t = await createPass(k.ctx, { planSlug: "insider" });
    const s = await createPass(k.ctx, { planSlug: "insider" });
    k.watch.receive(t.number, 700_000, `Pass ${t.number}`, { pool: "ironwood", transparentInputs: 1 });
    k.watch.receive(s.number, 700_000, `Pass ${s.number}`, { pool: "ironwood", transparentInputs: 0 });
    k.watch.mine(1);
    await pollWallet(k.ctx, "watch");
    await settlePasses(k.ctx);
    expect(warnings(k)).toEqual([{ passId: t.passId }]);
    expect((await getPassDTO(k.ctx, t.token))!.payments.map((p) => p.transparent)).toEqual([true]);
    expect((await getPassDTO(k.ctx, s.token))!.payments.map((p) => p.transparent)).toEqual([false]);
  });

  it("warns once per pass, even when a second transparent payment arrives", async () => {
    const k = await world();
    const t = await createPass(k.ctx, { planSlug: "insider" });
    k.watch.receive(t.number, 300_000, `Pass ${t.number}`, { pool: "ironwood", transparentInputs: 2 });
    k.watch.mine(1);
    await pollWallet(k.ctx, "watch");
    k.watch.receive(t.number, 400_000, `Pass ${t.number}`, { pool: "ironwood", transparentInputs: 1 });
    k.watch.mine(1);
    await pollWallet(k.ctx, "watch");
    expect(warnings(k)).toHaveLength(1);
  });

  it("has the warning in every language, naming the pass number", () => {
    for (const lang of ["ru", "en", "kk"] as const) {
      expect(TEXTS[lang]["pass.transparent_warning"]).toContain("{number}");
      expect(TEXTS[lang]["pass.transparent_warning"].length).toBeGreaterThan(80);
    }
  });
});
