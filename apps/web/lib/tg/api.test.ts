import { describe, expect, it, vi } from "vitest";
import { INIT_DATA_HEADER, REQUEST_TIMEOUT_MS, TgFailure, createLiveApi, failureOf, isBadSignIn, isForbidden, isNotFound, isSessionOld } from "./api";

type Call = { url: string; init: RequestInit };

function stub(status: number, body?: unknown) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (status === -1) throw new TypeError("Failed to fetch");
    return new Response(body === undefined ? null : typeof body === "string" ? body : JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

const INIT = "query_id=AA&user=%7B%22id%22%3A1%7D&auth_date=1&hash=abc";

describe("createLiveApi", () => {
  it("sends initData only in the header, never in the URL or body", async () => {
    const s = stub(200, { id: 8 });
    const api = createLiveApi(() => INIT, s.fetchImpl);
    await api.problem(8, "  the files don't open  ");
    const { url, init } = s.calls[0];
    expect(url).toBe("/api/tg/deals/8/problem");
    expect(new Headers(init.headers).get(INIT_DATA_HEADER)).toBe(INIT);
    expect(url).not.toContain("hash");
    expect(String(init.body)).toBe(JSON.stringify({ text: "the files don't open" }));
    expect(String(init.body)).not.toContain("auth_date");
  });

  it("cuts the delivered note to 200 and the problem to 1000 characters", async () => {
    const s = stub(200, {});
    const api = createLiveApi(() => INIT, s.fetchImpl);
    await api.delivered(7, "x".repeat(500));
    await api.problem(7, "y".repeat(2000));
    expect(JSON.parse(String(s.calls[0].init.body)).note).toHaveLength(200);
    expect(JSON.parse(String(s.calls[1].init.body)).text).toHaveLength(1000);
  });

  it("makes no request without initData (outside Telegram)", async () => {
    const s = stub(200, {});
    const api = createLiveApi(() => "", s.fetchImpl);
    const e = await api.me().catch((x: unknown) => x);
    expect(s.calls).toHaveLength(0);
    expect(e).toBeInstanceOf(TgFailure);
    expect(isBadSignIn(e)).toBe(true);
  });

  it("maps 401 reasons, 403, 404, 409 and 429", async () => {
    const cases: [number, unknown, (e: unknown) => boolean][] = [
      [401, { error: { code: "unauthorized", message: "old", reason: "expired" } }, isSessionOld],
      [401, { error: { code: "unauthorized", message: "stale", reason: "stale_for_action" } }, isSessionOld],
      [401, { error: { code: "unauthorized", message: "bad", reason: "invalid" } }, isBadSignIn],
      [403, { error: { code: "forbidden", message: "creator only" } }, isForbidden],
      [404, { error: { code: "not_found", message: "no" } }, isNotFound],
    ];
    for (const [status, body, check] of cases) {
      const s = stub(status, body);
      const e = await createLiveApi(() => INIT, s.fetchImpl).creator().catch((x: unknown) => x);
      expect(check(e)).toBe(true);
    }
    const conflict = await createLiveApi(() => INIT, stub(409, { error: { code: "conflict", message: "done" } }).fetchImpl)
      .received(8)
      .catch((x: unknown) => x as TgFailure);
    expect(conflict).toMatchObject({ status: 409, code: "conflict", tgCode: "conflict" });
    const rate = await createLiveApi(() => INIT, stub(429, "not json").fetchImpl)
      .deals()
      .catch((x: unknown) => x as TgFailure);
    expect(rate).toMatchObject({ status: 429, code: "rate_limited" });
  });

  it("reads a network failure as offline (status 0)", async () => {
    const e = await createLiveApi(() => INIT, stub(-1).fetchImpl).passes().catch((x: unknown) => x as TgFailure);
    expect(e).toMatchObject({ status: 0, code: "unavailable" });
  });

  it("gives up on a hung request after the timeout, as offline", async () => {
    vi.useFakeTimers();
    try {
      const hung = ((_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        })) as unknown as typeof fetch;
      const p = createLiveApi(() => INIT, hung).me().catch((x: unknown) => x as TgFailure);
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1);
      expect(await p).toMatchObject({ status: 0, code: "unavailable" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("returns nothing on 204 (forget)", async () => {
    const s = stub(204);
    await expect(createLiveApi(() => INIT, s.fetchImpl).forget(1057)).resolves.toBeUndefined();
    expect(s.calls[0].url).toBe("/api/tg/passes/1057/forget");
  });
});

describe("failureOf", () => {
  it("ignores unknown codes and reasons in the body and trims long messages", () => {
    const f = failureOf(401, { error: { code: "hacker", message: "m".repeat(500), reason: "nope" } });
    expect(f.tgCode).toBe("unauthorized");
    expect(f.reason).toBeUndefined();
    expect(f.message).toHaveLength(300);
    expect(failureOf(503, null)).toMatchObject({ tgCode: "unavailable", status: 503 });
  });
});
