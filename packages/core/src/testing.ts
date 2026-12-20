// Test and demo wiring: an in-memory database with every outside service faked.
import { openDb } from "./db.ts";
import { testConfig, type Config } from "./config.ts";
import { MemZecd } from "./mem-zecd.ts";
import { FakeTelegram } from "./fake-telegram.ts";
import type { Ctx, Logger, OverpayPort, RatesPort, RateValue, AiCompletion } from "./ports.ts";
import { almatyDate } from "./money.ts";

/** Fixed rates: ZEC/USD 678.87 and USD/KZT 465.59 (≈ 316 076 ₸ per ZEC, CoinGecko 19 Dec 15:03). */
export class FixedRates implements RatesPort {
  constructor(public zecUsdMicros = 678_870_000, public usdKztMicros = 465_590_000, private clock: { now(): number } = { now: () => Math.floor(Date.now() / 1000) }) {}
  private v(micros: number, source: string, date: string): RateValue { return { micros, source, date, stale: false }; }
  async liveZecUsd() { return this.v(this.zecUsdMicros, "fixed:coingecko", almatyDate(this.clock.now())); }
  async liveUsdKzt() { return this.v(this.usdKztMicros, "fixed:nbk", almatyDate(this.clock.now())); }
  async zecUsdOn(date: string) { return this.v(this.zecUsdMicros, "fixed:coingecko", date); }
  async usdKztOn(date: string) { return this.v(this.usdKztMicros, "fixed:nbk", date); }
}

/** AI stand-in for tests: answers with whatever the test queued, or "{}". */
export class ScriptedAi implements OverpayPort {
  readonly simulated = true;
  answers: string[] = [];
  prompts: { system: string; user: string; kind: string }[] = [];
  async complete(p: { system: string; user: string; maxCents: number; kind: "esep" | "deal_terms" | "dispute_summary" | "assistant" }): Promise<AiCompletion> {
    this.prompts.push({ system: p.system, user: p.user, kind: p.kind });
    return { text: this.answers.shift() ?? "{}", chargedCents: 1, model: "scripted", simulated: true };
  }
  async creditCents() { return 5000; }
}

export const silentLogger: Logger = { info() {}, warn() {}, error() {} };

export interface TestKit {
  ctx: Ctx;
  watch: MemZecd;
  escrow: MemZecd;
  tg: FakeTelegram;
  ai: ScriptedAi;
  rates: FixedRates;
  clock: { t: number; now(): number; advance(sec: number): void };
}

/** Fresh in-memory world. Starts at 2026-12-19T10:00:00Z (15:00 in Astana). */
export function makeTestKit(over: Partial<Config> = {}): TestKit {
  const clock = { t: 1797674400, now() { return this.t; }, advance(sec: number) { this.t += sec; } };
  const watch = new MemZecd("watch");
  const escrow = new MemZecd("escrow");
  const tg = new FakeTelegram();
  const ai = new ScriptedAi();
  const rates = new FixedRates(undefined, undefined, clock);
  const ctx: Ctx = {
    cfg: testConfig(over), db: openDb(":memory:"), clock, log: silentLogger,
    watch, escrow, tg, rates, ai,
  };
  return { ctx, watch, escrow, tg, ai, rates, clock };
}
