// The bot ends the process when polling dies (409, 401), and GET /api/health reports bot and job liveness (503 when stale).
import { describe, it, expect } from "vitest";
import { makeTestKit } from "@qaqpa/core/testing";
import { createBot } from "../src/bot/bot.ts";
import { createApp, jobStaleSec, type Liveness } from "../src/http/app.ts";

const TOKEN = "123456789:AAtest-token-that-must-never-show-up-xx";
const ok = (result: unknown) => ({ ok: true, result });
const no = (error_code: number, description: string) => ({ ok: false, error_code, description });
const ME = { id: 123456789, is_bot: true, first_name: "Test", username: "test_bot", can_join_groups: true, can_read_all_group_messages: false, supports_inline_queries: false };

type Answer = (body: Record<string, unknown>, signal?: AbortSignal) => unknown | Promise<unknown>;
/** A fake Bot API: one answer per method, read from the URL grammY builds. Records every method called. */
function fakeTelegram(answers: Record<string, Answer>) {
  const calls: string[] = [];
  const fetch = (async (url: string, init: { body?: unknown; signal?: AbortSignal }) => {
    const method = String(url).split("/").at(-1)!;
    calls.push(method);
    const body = typeof init.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : {};
    const answer = answers[method] ?? (() => ok(true));
    return new Response(JSON.stringify(await answer(body, init.signal)), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof globalThis.fetch;
  return { fetch, calls };
}
/** A promise and its resolve function (Promise.withResolvers is ES2024; the base tsconfig targets less). */
function deferred<T = void>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}
/** Never answers; rejects when grammY aborts the request (bot.stop()). */
const hang = (signal?: AbortSignal) => new Promise<never>((_, reject) => {
  signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
});

describe("bot: polling failures end the process", () => {
  it("409 (a second poller) calls onFatal once, after logging without the token; liveness says stopped", async () => {
    const kit = makeTestKit();
    const logged: unknown[] = [];
    kit.ctx.log = { info() {}, warn() {}, error: (...a: unknown[]) => { logged.push(a); } };
    let polls = 0;
    const tg = fakeTelegram({
      getMe: () => ok(ME),
      getUpdates: () => (++polls === 1 ? ok([]) : no(409, "Conflict: terminated by other getUpdates request")),
    });
    const fatal = deferred<unknown>();
    let fatalCalls = 0;
    const b = createBot(kit.ctx, TOKEN, { client: { fetch: tg.fetch }, onFatal: (e) => { fatalCalls++; fatal.resolve(e); } });
    await b.start();
    const e = await fatal.promise as { error_code?: number };
    expect(e.error_code).toBe(409);
    expect(fatalCalls).toBe(1);
    expect(b.liveness()).toEqual({ startedAt: kit.clock.now(), lastPollAt: kit.clock.now(), stopped: true });
    expect(JSON.stringify(logged)).toContain("bot polling stopped");
    expect(JSON.stringify(logged)).toContain("409");
    expect(JSON.stringify(logged)).not.toContain(TOKEN.split(":")[1]!);
  });

  it("401 at start: start() rejects (main.ts exits), onFatal is not called", async () => {
    const kit = makeTestKit();
    let fatalCalls = 0;
    const tg = fakeTelegram({ getMe: () => no(401, "Unauthorized") });
    const b = createBot(kit.ctx, TOKEN, { client: { fetch: tg.fetch }, onFatal: () => { fatalCalls++; } });
    await expect(b.start()).rejects.toMatchObject({ error_code: 401 });
    expect(fatalCalls).toBe(0);
    expect(tg.calls).not.toContain("getUpdates");
  });

  it("stop() ends polling without onFatal", async () => {
    const kit = makeTestKit();
    let fatalCalls = 0;
    const firstPoll = deferred();
    const tg = fakeTelegram({
      getMe: () => ok(ME),
      // stop() confirms the offset with limit 1; the long poll itself hangs until stop() aborts it
      getUpdates: (body, signal) => (body.limit === 1 ? ok([]) : (firstPoll.resolve(), hang(signal))),
    });
    const b = createBot(kit.ctx, TOKEN, { client: { fetch: tg.fetch }, onFatal: () => { fatalCalls++; } });
    await b.start();
    await firstPoll.promise;
    await b.stop();
    await new Promise((r) => setTimeout(r, 20));
    expect(fatalCalls).toBe(0);
    expect(b.liveness().stopped).toBe(false);
  });
});

describe("GET /api/health: liveness", () => {
  const live = (over: Partial<Liveness> = {}, now = 0): Liveness => ({
    bot: { startedAt: now - 300, lastPollAt: now - 10, stopped: false },
    jobs: { startedAt: now - 300, runs: [{ name: "passes", everySec: 15, lastRunAt: now - 5 }, { name: "retention", everySec: 3600, lastRunAt: null }] },
    ...over,
  });

  it("fresh bot and jobs: 200 with ok flags, seconds and job names only", async () => {
    const kit = makeTestKit();
    const now = kit.clock.now();
    const app = createApp(kit.ctx, { liveness: () => live({}, now) });
    const r = await app.request("/api/health");
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.bot).toEqual({ ok: true, lastPollSecAgo: 10 });
    expect(body.jobs).toEqual({ ok: true, stale: [] });
    expect(body).toMatchObject({ network: "testnet", zecd: { ok: true } });
  });

  it("503 when the bot is stale, never polled, or stopped; the body still says what works", async () => {
    const kit = makeTestKit();
    const now = kit.clock.now();
    let l = live({}, now);
    const app = createApp(kit.ctx, { liveness: () => l });
    for (const bot of [
      { startedAt: now - 300, lastPollAt: now - 121, stopped: false },  // the long poll hangs
      { startedAt: now - 121, lastPollAt: null, stopped: false },       // never answered
      { startedAt: now - 300, lastPollAt: now - 1, stopped: true },     // 409 or 401 while polling
    ]) {
      l = live({ bot }, now);
      const r = await app.request("/api/health");
      expect(r.status, JSON.stringify(bot)).toBe(503);
      const body = await r.json();
      expect(body.bot.ok).toBe(false);
      expect(body.zecd.ok).toBe(true);
    }
    l = live({ bot: { startedAt: now - 5, lastPollAt: null, stopped: false } }, now); // just started
    expect((await app.request("/api/health")).status).toBe(200);
    l = live({ bot: null }, now); // no bot token: nothing to judge
    const r = await app.request("/api/health");
    expect(r.status).toBe(200);
    expect((await r.json()).bot).toBeNull();
  });

  it("503 when a job has not finished a run for 3 periods (2 minutes at least); hourly jobs get 3 hours", async () => {
    const kit = makeTestKit();
    const now = kit.clock.now();
    expect(jobStaleSec(2)).toBe(120);
    expect(jobStaleSec(3600)).toBe(10_800);
    let l = live({ jobs: { startedAt: now - 3600, runs: [{ name: "passes", everySec: 15, lastRunAt: now - 121 }, { name: "retention", everySec: 3600, lastRunAt: null }] } }, now);
    const app = createApp(kit.ctx, { liveness: () => l });
    const r = await app.request("/api/health");
    expect(r.status).toBe(503);
    expect((await r.json()).jobs).toEqual({ ok: false, stale: ["passes"] });
    l = live({ jobs: { startedAt: now - 10_801, runs: [{ name: "retention", everySec: 3600, lastRunAt: null }] } }, now);
    expect((await (await app.request("/api/health")).json()).jobs).toEqual({ ok: false, stale: ["retention"] });
  });

  it("liveness is read on every request, inside the 15 s health cache", async () => {
    const kit = makeTestKit();
    const now = kit.clock.now();
    let l = live({}, now);
    const app = createApp(kit.ctx, { liveness: () => l });
    expect((await app.request("/api/health")).status).toBe(200);
    l = live({ bot: { startedAt: now - 300, lastPollAt: now - 500, stopped: false } }, now);
    expect((await app.request("/api/health")).status).toBe(503);
  });

  it("a real bot whose long poll hangs: 200, then 503 two minutes later; no token in the body", async () => {
    const kit = makeTestKit();
    const firstPoll = deferred();
    let polls = 0;
    const tg = fakeTelegram({
      getMe: () => ok(ME),
      getUpdates: (body, signal) => (body.limit === 1 ? ok([]) : ++polls === 1 ? (firstPoll.resolve(), ok([])) : hang(signal)),
    });
    const b = createBot(kit.ctx, TOKEN, { client: { fetch: tg.fetch }, onFatal: () => { throw new Error("not expected"); } });
    await b.start();
    await firstPoll.promise;
    await new Promise((r) => setTimeout(r, 10));
    const app = createApp(kit.ctx, { liveness: () => ({ bot: b.liveness(), jobs: null }) });
    const r1 = await app.request("/api/health");
    expect(r1.status).toBe(200);
    const body = await r1.text();
    expect(JSON.parse(body).bot).toEqual({ ok: true, lastPollSecAgo: 0 });
    expect(JSON.parse(body).jobs).toBeNull();
    expect(body).not.toContain(TOKEN.split(":")[1]!);
    kit.clock.advance(121);
    expect((await app.request("/api/health")).status).toBe(503);
    await b.stop();
  });
});
