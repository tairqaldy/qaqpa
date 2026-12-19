import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { openDb } from "../src/db.ts";
import { createRates, parseNbkXml } from "../src/rates.ts";
import type { Logger } from "../src/ports.ts";

const fx = (n: string) => readFileSync(new URL(`./fixtures/rates/${n}`, import.meta.url), "utf8");
const NBK = fx("nbk-18.12.2026.xml");
const SIMPLE = fx("coingecko-simple.json");
const HIST = fx("coingecko-history-18-12-2026.json");
const EMPTY_XML = `<?xml version="1.0"?><rates><date>%D%</date></rates>`;

// 2026-12-19 12:00 Almaty = 07:00 UTC
const T0 = Date.UTC(2026, 11, 19, 7, 0, 0) / 1000;

function setup(handler: (url: string) => Response | Promise<Response>) {
  const clock = { t: T0, now() { return this.t; } };
  const urls: string[] = [];
  const warns: string[] = [];
  const log: Logger = { info() {}, error() {}, warn: (m) => { warns.push(m); } };
  const f = (async (u: string | URL | Request) => { urls.push(String(u)); return handler(String(u)); }) as typeof fetch;
  const db = openDb(":memory:");
  const rates = createRates({ db, clock, log, fetch: f });
  return { rates, clock, urls, warns, db };
}
const txt = (s: string, status = 200) => new Response(s, { status });

describe("parseNbkXml", () => {
  it("reads USD and the date of the XML", () => {
    const p = parseNbkXml(NBK)!;
    expect(p.date).toBe("2026-12-18");
    expect(p.usdKztMicros).toBe(464_160_000);
  });
  it("returns null without USD or date", () => {
    expect(parseNbkXml("<rates></rates>")).toBeNull();
    expect(parseNbkXml(EMPTY_XML.replace("%D%", "18.12.2026"))).toBeNull();
    expect(parseNbkXml("garbage")).toBeNull();
  });
});

describe("rates", () => {
  it("caches NBK per date: the second call makes no fetch", async () => {
    const s = setup(() => txt(NBK));
    const a = await s.rates.usdKztOn("2026-12-18");
    expect(a).toMatchObject({ micros: 464_160_000, source: "nbk:18.12.2026", stale: false });
    s.clock.t += 86400 * 3;
    const b = await s.rates.usdKztOn("2026-12-18");
    expect(b.micros).toBe(a.micros);
    expect(s.urls).toHaveLength(1);
    expect(s.urls[0]).toContain("fdate=18.12.2026");
  });

  it("steps back up to 7 days when a date has no USD rate", async () => {
    const s = setup((u) => txt(u.includes("fdate=18.12.2026") ? NBK : EMPTY_XML.replace("%D%", "x")));
    const r = await s.rates.usdKztOn("2026-12-20");
    expect(r).toMatchObject({ micros: 464_160_000, source: "nbk:18.12.2026", date: "2026-12-20" });
    expect(s.urls.map((u) => u.split("fdate=")[1])).toEqual(["20.12.2026", "19.12.2026", "18.12.2026"]);
  });

  it("fails after 8 empty days when nothing is cached", async () => {
    const s = setup(() => txt(EMPTY_XML.replace("%D%", "x")));
    await expect(s.rates.usdKztOn("2026-12-20")).rejects.toMatchObject({ code: "unavailable", message: "Rates are unavailable" });
    expect(s.urls).toHaveLength(8);
  });

  it("refreshes today's NBK row at most hourly", async () => {
    const s = setup(() => txt(NBK));
    await s.rates.liveUsdKzt();
    s.clock.t += 1800; await s.rates.liveUsdKzt();
    expect(s.urls).toHaveLength(1);
    s.clock.t += 1900; await s.rates.liveUsdKzt();
    expect(s.urls).toHaveLength(2);
    expect(s.urls[0]).toContain("fdate=19.12.2026");
  });

  it("live ZEC/USD is cached 60 s then refetched", async () => {
    const s = setup(() => txt(SIMPLE));
    const a = await s.rates.liveZecUsd();
    expect(a.micros).toBe(677_190_000);
    s.clock.t += 59; await s.rates.liveZecUsd();
    expect(s.urls).toHaveLength(1);
    s.clock.t += 2; await s.rates.liveZecUsd();
    expect(s.urls).toHaveLength(2);
  });

  it("history ZEC/USD is cached forever for a past date", async () => {
    const s = setup(() => txt(HIST));
    const a = await s.rates.zecUsdOn("2026-12-18");
    expect(a).toMatchObject({ micros: 656_343_714, source: "coingecko:history", stale: false });
    s.clock.t += 86400 * 30;
    await s.rates.zecUsdOn("2026-12-18");
    expect(s.urls).toHaveLength(1);
    expect(s.urls[0]).toContain("date=18-12-2026&localization=false");
  });

  it("serves the last cached value as stale when a fetch fails", async () => {
    let fail = false;
    const s = setup(() => { if (fail) throw new Error("boom"); return txt(u(s)); });
    function u(_: unknown) { return SIMPLE; }
    await s.rates.liveZecUsd();
    fail = true; s.clock.t += 120;
    const r = await s.rates.liveZecUsd();
    expect(r).toMatchObject({ micros: 677_190_000, stale: true });
    expect(s.warns.length).toBe(1);
  });

  it("stale NBK on HTTP error uses the latest cached row", async () => {
    let fail = false;
    const s = setup(() => (fail ? txt("no", 500) : txt(NBK)));
    await s.rates.usdKztOn("2026-12-18");
    fail = true;
    const r = await s.rates.usdKztOn("2026-12-19");
    expect(r).toMatchObject({ micros: 464_160_000, stale: true, date: "2026-12-18" });
  });

  it("throws unavailable when nothing is cached", async () => {
    const s = setup(() => txt("x", 503));
    await expect(s.rates.liveZecUsd()).rejects.toMatchObject({ code: "unavailable" });
    await expect(s.rates.zecUsdOn("2026-12-01")).rejects.toMatchObject({ code: "unavailable" });
    await expect(s.rates.liveUsdKzt()).rejects.toMatchObject({ code: "unavailable" });
  });
});
