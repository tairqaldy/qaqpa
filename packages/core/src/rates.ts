// Rates: National Bank of Kazakhstan USD/KZT and CoinGecko ZEC/USD, cached in the `rates` table. Owner: W-RATES.
// Spec: architecture.md §8.3, tz.md F-RATE-*. No API keys; only a date or a coin id is ever sent.
import type { Db } from "./db.ts";
import { one, run } from "./db.ts";
import type { Clock, Logger, RatesPort, RateValue } from "./ports.ts";
import { AppError } from "./common.ts";
import { almatyDate, decimalToMicros } from "./money.ts";

export interface RatesOptions { db: Db; clock: Clock; log: Logger; fetch?: typeof fetch }

const UA = "qaqpa/0.1";
const TIMEOUT_MS = 8000;
const LIVE_TTL_S = 60;
const NBK_REFRESH_S = 3600;
const MAX_STEPBACK_DAYS = 7;

interface Row { date: string; pair: string; value_micros: number; source: string; fetched_at: number }

/** Parses the NBK get_rates.cfm XML; returns USD/KZT in micros and the date the XML states (DD.MM.YYYY → YYYY-MM-DD). */
export function parseNbkXml(xml: string): { usdKztMicros: number; date: string } | null {
  const d = /<rates>[\s\S]*?<date>\s*(\d{2})\.(\d{2})\.(\d{4})\s*<\/date>/.exec(xml);
  if (!d) return null;
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const item = m[1]!;
    if (!/<title>\s*USD\s*<\/title>/.test(item)) continue;
    const price = /<description>\s*([\d.]+)\s*<\/description>/.exec(item)?.[1];
    const quant = Number(/<quant>\s*(\d+)\s*<\/quant>/.exec(item)?.[1] ?? "1");
    if (!price || !(quant > 0)) return null;
    const micros = Math.round(decimalToMicros(price) / quant);
    if (!(micros > 0)) return null;
    return { usdKztMicros: micros, date: `${d[3]}-${d[2]}-${d[1]}` };
  }
  return null;
}

function ddmmyyyy(date: string, sep: string): string { const [y, m, d] = date.split("-"); return `${d}${sep}${m}${sep}${y}`; }
function dayBefore(date: string): string { return new Date(Date.parse(date + "T00:00:00Z") - 86400_000).toISOString().slice(0, 10); }

export function createRates(opts: RatesOptions): RatesPort {
  const { db, clock, log } = opts;
  const doFetch = opts.fetch ?? fetch;
  let live: { micros: number; at: number } | null = null;

  async function get(url: string, kind: "text" | "json"): Promise<unknown> {
    const res = await doFetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`http ${res.status}`);
    return kind === "text" ? await res.text() : await res.json();
  }
  const getRow = (date: string, pair: string) => one<Row>(db, "SELECT * FROM rates WHERE date = ? AND pair = ?", date, pair);
  const latestRow = (pair: string, upTo?: string) => upTo
    ? one<Row>(db, "SELECT * FROM rates WHERE pair = ? AND date <= ? ORDER BY date DESC LIMIT 1", pair, upTo)
      ?? one<Row>(db, "SELECT * FROM rates WHERE pair = ? ORDER BY date DESC LIMIT 1", pair)
    : one<Row>(db, "SELECT * FROM rates WHERE pair = ? ORDER BY date DESC LIMIT 1", pair);
  function store(date: string, pair: string, micros: number, source: string): void {
    run(db, `INSERT INTO rates(date, pair, value_micros, source, fetched_at, stale) VALUES (?, ?, ?, ?, ?, 0)
      ON CONFLICT(date, pair) DO UPDATE SET value_micros = excluded.value_micros, source = excluded.source, fetched_at = excluded.fetched_at, stale = 0`,
      date, pair, micros, source, clock.now());
  }
  const val = (r: Row, stale: boolean): RateValue => ({ micros: r.value_micros, source: r.source, date: r.date, stale });
  function fallback(pair: string, upTo: string | undefined, what: string, err: unknown): RateValue {
    const r = latestRow(pair, upTo);
    if (!r) throw new AppError("unavailable", "Rates are unavailable");
    log.warn("rates: fetch failed, serving last known value", { what, pair, error: err instanceof Error ? err.message : String(err) });
    return val(r, true);
  }

  async function fetchNbk(date: string): Promise<{ micros: number; source: string }> {
    let d = date;
    for (let i = 0; i <= MAX_STEPBACK_DAYS; i++, d = dayBefore(d)) {
      const xml = (await get(`https://nationalbank.kz/rss/get_rates.cfm?fdate=${ddmmyyyy(d, ".")}`, "text")) as string;
      const p = parseNbkXml(xml);
      if (p) return { micros: p.usdKztMicros, source: `nbk:${ddmmyyyy(p.date, ".")}` };
    }
    throw new Error("no USD rate within 7 days");
  }

  async function usdKztOn(date: string): Promise<RateValue> {
    const today = almatyDate(clock.now());
    const cached = getRow(date, "USDKZT");
    if (cached && (date < today || clock.now() - cached.fetched_at < NBK_REFRESH_S)) return val(cached, false);
    try {
      const f = await fetchNbk(date);
      store(date, "USDKZT", f.micros, f.source);
      return { micros: f.micros, source: f.source, date, stale: false };
    } catch (e) {
      return fallback("USDKZT", date, "nbk", e);
    }
  }

  async function liveZecUsd(): Promise<RateValue> {
    const now = clock.now();
    const today = almatyDate(now);
    if (live && now - live.at < LIVE_TTL_S) return { micros: live.micros, source: "coingecko:live", date: today, stale: false };
    try {
      const j = (await get("https://api.coingecko.com/api/v3/simple/price?ids=zcash&vs_currencies=usd", "json")) as { zcash?: { usd?: number } };
      const usd = j?.zcash?.usd;
      if (typeof usd !== "number" || !(usd > 0)) throw new Error("bad response");
      const micros = decimalToMicros(usd);
      live = { micros, at: now };
      store(today, "ZECUSD", micros, "coingecko:live");
      return { micros, source: "coingecko:live", date: today, stale: false };
    } catch (e) {
      return fallback("ZECUSD", undefined, "coingecko-live", e);
    }
  }

  async function zecUsdOn(date: string): Promise<RateValue> {
    if (date >= almatyDate(clock.now())) return liveZecUsd(); // today's history is not final
    const cached = getRow(date, "ZECUSD");
    if (cached && cached.source === "coingecko:history") return val(cached, false);
    try {
      const j = (await get(`https://api.coingecko.com/api/v3/coins/zcash/history?date=${ddmmyyyy(date, "-")}&localization=false`, "json")) as
        { market_data?: { current_price?: { usd?: number } } };
      const usd = j?.market_data?.current_price?.usd;
      if (typeof usd !== "number" || !(usd > 0)) throw new Error("no price for date");
      const micros = decimalToMicros(usd);
      store(date, "ZECUSD", micros, "coingecko:history");
      return { micros, source: "coingecko:history", date, stale: false };
    } catch (e) {
      return fallback("ZECUSD", date, "coingecko-history", e);
    }
  }

  return {
    liveZecUsd,
    liveUsdKzt: () => usdKztOn(almatyDate(clock.now())),
    zecUsdOn,
    usdKztOn,
  };
}
