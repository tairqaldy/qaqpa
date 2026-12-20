// The bot's assistant straight through OpenAI (OPENAI_API_KEY), in place of Overpay. Only assistant.ts uses it: Esep and
// deal terms stay on Overpay. The key goes to api.openai.com and nowhere else, and never into a log or an error.
import { AppError } from "./common.ts";
import { MAX_TOKENS, parseToolCalls, parseUsage, type AiCompletionWithUsage, type AiRequest } from "./overpay.ts";
import type { Ctx, OverpayPort } from "./ports.ts";

const URL = "https://api.openai.com/v1/chat/completions";
const TIMEOUT_MS = 30_000;

/** Cents per million tokens [in, out], OpenAI's list price. A model not listed counts at the last, dearer line. */
const RATES: [string, number, number][] = [["gpt-4.1-mini", 40, 160], ["gpt-4.1-nano", 10, 40], ["", 500, 3000]];

export function createOpenAi(opts: { key: string; model: string; fetch?: typeof fetch }): OverpayPort {
  const send = opts.fetch ?? globalThis.fetch.bind(globalThis);
  return {
    simulated: false,
    async complete(p: AiRequest) {
      const maxTokens = p.maxTokens ?? MAX_TOKENS[p.kind] ?? 600;
      let body: any;
      try {
        const res = await send(URL, {
          method: "POST",
          headers: { authorization: `Bearer ${opts.key}`, "content-type": "application/json" },
          signal: AbortSignal.timeout(TIMEOUT_MS),
          body: JSON.stringify({
            model: opts.model,
            messages: [{ role: "system", content: p.system }, ...(p.history ?? []), { role: "user", content: p.user }],
            max_completion_tokens: maxTokens,
            store: false,
            ...(p.tools?.length ? { tools: p.tools, tool_choice: "auto" } : {}),
          }),
        });
        // The status only: OpenAI's own message can quote part of the key.
        if (!res.ok) throw new AppError("unavailable", `OpenAI answered ${res.status}`);
        body = await res.json();
      } catch (e) {
        throw e instanceof AppError ? e : new AppError("unavailable", "AI is unavailable");
      }
      const m = body?.choices?.[0]?.message;
      if (!m) throw new AppError("unavailable", "AI request was refused");
      const usage = parseUsage(body.usage, maxTokens);
      const [, inRate, outRate] = RATES.find(([name]) => opts.model.startsWith(name))!;
      const cents = ((usage?.promptTokens ?? 0) * inRate + (usage?.completionTokens ?? maxTokens) * outRate) / 1e6;
      const toolCalls = p.tools?.length ? parseToolCalls(m.tool_calls) : [];
      const out: AiCompletionWithUsage = {
        text: typeof m.content === "string" ? m.content : "",
        chargedCents: Math.round(cents * 10_000) / 10_000,
        model: typeof body.model === "string" ? body.model : opts.model,
        simulated: false,
        ...(toolCalls.length ? { toolCalls } : {}),
        ...(usage ? { usage } : {}),
      };
      return out;
    },
    async creditCents() { return null; },
  };
}

/** Who answers in the bot: OpenAI when its key is set, else the same Overpay client as the rest. */
export const assistantAi = (ctx: Ctx): OverpayPort => ctx.assistantAi ?? ctx.ai;
