import { describe, expect, it } from "vitest";
import { askAssistant } from "../src/assistant.ts";
import { loadConfig } from "../src/config.ts";
import { createOpenAi } from "../src/openai.ts";
import { makeTestKit } from "../src/testing.ts";

const KEY = "sk-proj-TESTKEY";
function stub(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify(body), { status }); }) as unknown as typeof fetch;
  return { f, calls };
}

describe("the assistant on OpenAI", () => {
  it("answers through OpenAI, not Overpay, with tools, and counts the cost", async () => {
    const k = makeTestKit();
    k.ctx.ai = { simulated: false, complete: async () => { throw new Error("Overpay was called"); }, creditCents: async () => 1 };
    const { f, calls } = stub(200, {
      model: "gpt-4.1-mini-2025-04-14", usage: { prompt_tokens: 1000, completion_tokens: 100 },
      choices: [{ message: { content: null, tool_calls: [{ function: { name: "start_deal", arguments: '{"role":"seller"}' } }] } }],
    });
    k.ctx.assistantAi = createOpenAi({ key: KEY, model: "gpt-4.1-mini", fetch: f });
    const r = await askAssistant(k.ctx, { tgId: "777", text: "sell my logo design", history: [], lang: "en" });
    expect(r).toMatchObject({ action: { type: "start_deal", role: "seller" }, costCents: 0.056 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://api.openai.com/v1/chat/completions");
    expect(JSON.parse(calls[0]!.init.body as string)).toMatchObject({ model: "gpt-4.1-mini", store: false, tool_choice: "auto" });
  });

  it("keeps OpenAI's message, which can quote the key, out of the error", async () => {
    const { f } = stub(401, { error: { message: `Incorrect API key provided: ${KEY}` } });
    const err = await createOpenAi({ key: KEY, model: "gpt-4.1-mini", fetch: f })
      .complete({ system: "s", user: "u", maxCents: 5, kind: "assistant" }).catch((e: Error) => e);
    expect((err as Error).message).toBe("OpenAI answered 401");
  });

  it("refuses to start with an OpenAI key in OVERPAY_TOKEN, without printing it", () => {
    const env = { DEMO_MODE: "1", ADMIN_TOKEN: "test-admin-token-123456", OVERPAY_TOKEN: KEY };
    expect(() => loadConfig(env)).toThrow(/OPENAI_API_KEY/);
    try { loadConfig(env); } catch (e) { expect((e as Error).message).not.toContain(KEY); }
  });
});
