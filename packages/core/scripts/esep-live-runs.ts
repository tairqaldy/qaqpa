// N Esep reports in a row, logged (redacted) to docs/api-examples/overpay-live-runs.json: success, fallback reason,
// tokens, cost. Each live run is a paid Overpay inference call (~0.6 ¢); the operator runs this, with his own env.
//
// Against the running server (its real ledger, its Overpay key; restart it first so it has this code):
//   cd packages/core && ADMIN_TOKEN=… node --import tsx scripts/esep-live-runs.ts --api http://127.0.0.1:3101 --n 10
// Straight through core, on a COPY of the database (it writes ai_runs rows), with OVERPAY_* from an env file:
//   cd packages/core && node --env-file=../../.env.live --import tsx scripts/esep-live-runs.ts --db /tmp/qaqpa-copy.db --n 10
// Dry run, no money, no database needed (FakeOverpay on a seeded in-memory ledger; writes to --out only):
//   cd packages/core && node --import tsx scripts/esep-live-runs.ts --fake --n 3 --out /tmp/runs.json
//
// Options: --from 2026-12-01 --to 2026-12-31 --regime simplified --langs ru,en --max-cents 20 (stop once spent)
//          --note-extra '{"reasoning_effort":"low"}' (core mode: extra buyer_note fields, to test what Overpay forwards)
//          --with-output: also log the report text and income totals on a mainnet ledger (the log is in the public
//          repo; on testnet they are always logged, the tenge values being illustrative)
// Never printed or logged: ADMIN_TOKEN, OVERPAY_TOKEN, addresses, txids, Telegram ids (the Esep payload has none).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { loadConfig } from "../src/config.ts";
import { openDb } from "../src/db.ts";
import { consoleLogger, systemClock, type Ctx } from "../src/ports.ts";
import { MemZecd } from "../src/mem-zecd.ts";
import { FakeTelegram } from "../src/fake-telegram.ts";
import { createRates } from "../src/rates.ts";
import { createFakeOverpay, createOverpay } from "../src/overpay.ts";
import { runEsepReport, type EsepRunResult, type Lang, type Regime } from "../src/esep.ts";

const { values: a } = parseArgs({
  options: {
    api: { type: "string" }, db: { type: "string" }, fake: { type: "boolean", default: false },
    n: { type: "string", default: "10" }, from: { type: "string", default: "2026-12-01" }, to: { type: "string", default: "2026-12-31" },
    regime: { type: "string", default: "simplified" }, langs: { type: "string", default: "ru,en" },
    "max-cents": { type: "string", default: "20" }, "note-extra": { type: "string" }, "with-output": { type: "boolean", default: false },
    out: { type: "string", default: fileURLToPath(new URL("../../../docs/api-examples/overpay-live-runs.json", import.meta.url)) },
  },
});

const n = Math.max(1, Math.min(50, Number(a.n) || 10));
const maxCents = Number(a["max-cents"]) || 20;
const langs = a.langs!.split(",").map((x) => x.trim()).filter((x): x is Lang => x === "ru" || x === "en" || x === "kk");
if (!langs.length) throw new Error("--langs: ru, en and/or kk");
const regime = a.regime as Regime;
const modes = [a.api ? "api" : null, a.db ? "core" : null, a.fake ? "fake" : null].filter(Boolean);
if (modes.length !== 1) throw new Error("pick exactly one of --api <url>, --db <copy of the database>, --fake");
const mode = modes[0] as "api" | "core" | "fake";

/** Belt and braces: whatever looks like an address, a txid or a key is masked before it is written. */
function redact<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)
    .replace(/\b(?:u1|utest1|zs1|ztestsapling1|t1|tm)[0-9a-z]{30,}\b/gi, "[address]")
    .replace(/\b[0-9a-f]{64}\b/gi, "[hash]")
    .replace(/\bop_[A-Za-z0-9_-]{8,}\b/g, "[key]")) as T;
}

type Run = (lang: Lang) => Promise<EsepRunResult>;

async function viaApi(base: string): Promise<Run> {
  const token = process.env.ADMIN_TOKEN;
  if (!token) throw new Error("ADMIN_TOKEN is empty");
  const url = new URL("/api/admin/esep/report", base);
  if (!/^(127\.0\.0\.1|localhost|\[::1\]|homeserver)$/.test(url.hostname) && url.protocol !== "https:") throw new Error("use https for a non-local server");
  return async (lang) => {
    const r = await fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ from: a.from, to: a.to, regime, lang }), signal: AbortSignal.timeout(180_000),
    });
    const j = (await r.json().catch(() => ({}))) as Partial<EsepRunResult> & { error?: { message?: string } };
    if (!r.ok) throw new Error(`HTTP ${r.status}: ${String(j.error?.message ?? "error").slice(0, 120)}`);
    return { attempts: 0, problem: null, repaired: [], usage: null, model: null, ...j } as EsepRunResult;
  };
}

async function viaCore(): Promise<Run> {
  let ctx: Ctx;
  if (mode === "fake") {
    // An in-memory ledger with one December payment, so the report has non-zero numbers.
    const { makeTestKit } = await import("../src/testing.ts");
    const { seedPlan, seedPass, seedReceipt, seedEvent, T0 } = await import("../test/ledger-seed.ts");
    const k = makeTestKit();
    const plan = seedPlan(k.ctx, "Qaqpa Insider (test)", 200_000);
    const pass = seedPass(k.ctx, plan, 1001);
    seedReceipt(k.ctx, { passId: pass, zat: 641_309 });
    seedEvent(k.ctx, "pass.activated", T0, pass);
    ctx = k.ctx;
    ctx.ai = createFakeOverpay();
  } else {
    const cfg = { ...loadConfig(process.env, () => {}), DATABASE_PATH: a.db! };
    if (!cfg.OVERPAY_TOKEN) throw new Error("OVERPAY_TOKEN is empty: pass the live env (node --env-file=…)");
    const db = openDb(a.db!);
    let extra: Record<string, unknown> | undefined;
    if (a["note-extra"]) extra = JSON.parse(a["note-extra"]) as Record<string, unknown>;
    ctx = {
      cfg, db, clock: systemClock, log: consoleLogger, watch: new MemZecd("esep-runs"), escrow: null, tg: new FakeTelegram(),
      rates: createRates({ db, clock: systemClock, log: consoleLogger }),
      ai: createOverpay({ baseUrl: cfg.OVERPAY_BASE_URL, token: cfg.OVERPAY_TOKEN, model: cfg.OVERPAY_MODEL, maxCentsPerCall: cfg.OVERPAY_MAX_CENTS_PER_CALL, noteExtra: extra }),
    };
  }
  return (lang) => runEsepReport(ctx, { from: a.from!, to: a.to!, regime, lang });
}

const go = mode === "api" ? await viaApi(a.api!) : await viaCore();
const log = JSON.parse(readFileSync(a.out!, "utf8")) as { run: number }[];
let next = Math.max(0, ...log.map((r) => r.run)) + 1;
let spent = 0, ok = 0, done = 0;
const tokens = { prompt: 0, completion: 0, reasoning: 0 };

for (let i = 0; i < n; i++) {
  if (spent >= maxCents) { console.log(`stop: spent ${spent.toFixed(4)} ¢ ≥ --max-cents ${maxCents}`); break; }
  const lang = langs[i % langs.length]!;
  const at = new Date().toISOString();
  let entry: Record<string, unknown>;
  try {
    const r = await go(lang);
    const c = (r.payload?.computed ?? {}) as { income_kzt?: number; tax_kzt?: number; payments?: number };
    // The report and the income totals are a mainnet owner's real business numbers: kept only on testnet or when asked.
    const network = r.payload?.network === "testnet" || r.payload?.network === "mainnet" ? r.payload.network : null;
    const full = network === "testnet" || a["with-output"];
    entry = {
      run: next++, kind: "esep", lang, mode, network, model: r.model, costCents: r.costCents, ok: !r.fallback, at,
      attempts: r.attempts, fallbackReason: r.fallback ? r.problem : null, repaired: r.repaired, problem: r.problem,
      usage: r.usage, simulated: r.simulated,
      period: { from: a.from, to: a.to, regime },
      ...(a["note-extra"] ? { noteExtra: JSON.parse(a["note-extra"]) } : {}),
      ...(full ? { totals: { income_kzt: c.income_kzt ?? null, tax_kzt: c.tax_kzt ?? null, payments: c.payments ?? null }, output: r.report } : {}),
    };
    spent += r.costCents; done++; if (!r.fallback) ok++;
    tokens.prompt += r.usage?.promptTokens ?? 0; tokens.completion += r.usage?.completionTokens ?? 0; tokens.reasoning += r.usage?.reasoningTokens ?? 0;
    console.log(`#${entry.run} ${lang} ${r.fallback ? "FALLBACK " + r.problem : "ok"}${r.repaired.length ? ` (repaired: ${r.repaired.join("; ")})` : ""} · ${r.costCents} ¢ · ${r.attempts} call(s) · ${r.usage?.completionTokens ?? "?"} out tokens`);
  } catch (e) {
    entry = { run: next++, kind: "esep", lang, mode, ok: false, at, error: String((e as Error).message).slice(0, 160) };
    done++;
    console.log(`#${entry.run} ${lang} ERROR ${entry.error}`);
    if (/credits are empty|spend limit/i.test(String(entry.error))) { log.push(redact(entry) as { run: number }); break; }
  }
  log.push(redact(entry) as { run: number });
  writeFileSync(a.out!, JSON.stringify(log, null, 2) + "\n");   // after every run, so a crash keeps what was paid for
}

writeFileSync(a.out!, JSON.stringify(log, null, 2) + "\n");
console.log(`${ok}/${done} passed the number check · ${spent.toFixed(4)} ¢ in all · ${done ? (spent / done).toFixed(4) : "0"} ¢ per report · tokens in ${tokens.prompt}, out ${tokens.completion} (reasoning ${tokens.reasoning}) → ${a.out}`);
