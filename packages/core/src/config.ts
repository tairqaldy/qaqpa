import { randomBytes } from "node:crypto";
import { z } from "zod";

const bool = z
  .union([z.literal("0"), z.literal("1"), z.literal("true"), z.literal("false"), z.literal("")])
  .optional()
  .transform((v) => v === "1" || v === "true");
const int = (d: number) => z.coerce.number().int().default(d);
const str = (d: string) => z.string().default(d);

export const ConfigSchema = z.object({
  NETWORK: z.enum(["testnet", "mainnet"]).default("testnet"),
  DEMO_MODE: bool,
  PUBLIC_BASE_URL: str("http://localhost:3100"), // the web app: links in bot messages point here
  API_PORT: int(3101),
  API_HOST: str("127.0.0.1"),
  // 1 only when the API is reachable solely through our own proxy that appends the client to X-Forwarded-For:
  // rate limits then key on that last hop. Default: the TCP peer address; X-Forwarded-For is ignored.
  TRUST_PROXY: bool,
  ADMIN_TOKEN: str(""),
  CREATOR_TG_ID: str(""), // optional: only this Telegram id may set up paid channels through the bot
  DATABASE_PATH: str("./data/qaqpa.db"),

  ZECD_URL: str(""), // empty = in-memory MemZecd (demo, tests)
  ZECD_RPC_USER: str("qaqpa"),
  ZECD_RPC_PASSWORD: str(""),
  ADDRESS_INDEX_OFFSET: int(1000),
  ZECD_ACCOUNT: int(0),

  TELEGRAM_BOT_TOKEN: str(""), // empty = FakeTelegram (logs only)
  TELEGRAM_CHANNEL_ID: str(""),
  REMINDER_OFFSETS_SEC: str("259200,86400"),
  // Mini App (apps/server/src/http/miniapp-routes.ts): how old Telegram's signed launch data may be on any request,
  // 60 s to 7 days; empty = 1 day. A POST also needs it under an hour old.
  MINIAPP_MAX_AGE_SEC: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().min(60).max(604_800).default(86_400)),

  OVERPAY_BASE_URL: str("https://overpay.com"),
  OVERPAY_TOKEN: str(""), // empty = FakeOverpay
  OVERPAY_MODEL: str("openai/gpt-5-mini"),
  OVERPAY_ASSISTANT_MODEL: str("off"), // the bot's assistant through Overpay (assistant.ts), e.g. ~anthropic/claude-haiku-latest; "off" = not through Overpay
  OVERPAY_MAX_CENTS_PER_CALL: int(5),
  OPENAI_API_KEY: str(""), // set = the bot's assistant answers through OpenAI (openai.ts); empty = through Overpay
  OPENAI_ASSISTANT_MODEL: str("gpt-4.1-mini"),
  ESEP_REPORT_PRICE_ZAT: int(100000), // Esep for hire (reports.ts): price of one report, 0.001 ZEC (TAZ on testnet)
  AI_MAX_CENTS_PER_HOUR: int(100), // global cap on AI spend (ai_runs.cost_cents) in any hour; deal drafts stop above it

  DEFAULT_LANG: z.enum(["ru", "en", "kk"]).default("ru"),

  ESCROW_ENABLED: bool,
  ESCROW_ZECD_URL: str(""), // empty = in-memory MemZecd
  ESCROW_ZECD_RPC_USER: str("kepil"),
  ESCROW_ZECD_RPC_PASSWORD: str(""),
  ESCROW_FEE_BPS: int(100),
  ESCROW_MIN_FEE_ZAT: int(10000),
  ESCROW_NETWORK_FEE_ZAT: int(10000), // ZIP-317 estimate kept back from refunds
  ESCROW_MAX_DEAL_ZAT: int(100000000),
  ESCROW_MAX_OPEN_ZAT: int(300000000),
  // At least 30 minutes (deals.ts MIN_PAY_WINDOW_SEC): acceptance refuses a deadline that leaves less time to pay.
  ESCROW_PAY_WINDOW_SEC: z.coerce.number().int().min(1800, "ESCROW_PAY_WINDOW_SEC must be at least 1800 (30 minutes to pay)").default(3600),
  ESCROW_ACCEPT_WINDOW_SEC: int(172800),
  ESCROW_SPEND_CONFS: int(10), // ZIP-315; zecd itself will not spend received notes earlier (checked on testnet). 3 only in demo mode with the in-memory wallet
  // Channel sales: confirmations the buyer's payment needs before the seller is told "funded, hand the channel over"
  // (handing it over cannot be undone, a 1-block payment can be reorged away). Service deals start at 1. At most 3:
  // listsinceblock stops reporting a receipt at 3 confirmations (receipts.ts LIST_TARGET_CONFS), and deeper counts are
  // refreshed only for funded deals, so a higher value would never be reached.
  FUND_NOTIFY_CONFS: z.coerce.number().int().min(1).max(3).default(3),
  DATA_RETENTION_DAYS: int(30),
  RETENTION_PARTIAL_DAYS: int(30), // a partly paid pass forgets its Telegram ids this long after its last activity (retention.ts)
  RETENTION_TEXT_DAYS: int(30),    // payment memos, delivery notes and dispute text go this long after a pass or deal closes

  POLL_INTERVAL_SEC: int(10),
});

export type Config = z.infer<typeof ConfigSchema>;

export const ADMIN_TOKEN_MIN_LENGTH = 24;
/** Stand-ins people leave in a config, the docs' own example included (docs/spec/architecture.md). Compared whole. */
const ADMIN_TOKEN_PLACEHOLDERS = new Set(["admin", "secret", "test", "password", "token", "qaqpa", "demo", "example", "placeholder", "changeme", "change-me-long-random"]);
/** Anywhere in the token: it says it was meant to be replaced. */
const ADMIN_TOKEN_PLACEHOLDER_PARTS = ["changeme", "replaceme", "yourtoken", "placeholder"];

/**
 * Why this ADMIN_TOKEN is refused, or null when it is good enough: not empty, not a placeholder, at least 24 characters,
 * at least 8 different characters, no short pattern said three times in a row ("adminadminadmin…"), and not mostly a run
 * (each character one step from the last, like "abcd…", "1234…"). Random hex passes too: 8, not 10, different
 * characters, as about 1 in 150 random 24-character hex tokens has fewer than 10.
 */
export function adminTokenProblem(token: string): string | null {
  if (token.length === 0) return "it is empty";
  const lower = token.toLowerCase();
  const squashed = lower.replace(/[^a-z0-9]/g, "");
  if (ADMIN_TOKEN_PLACEHOLDERS.has(lower) || ADMIN_TOKEN_PLACEHOLDERS.has(squashed) || ADMIN_TOKEN_PLACEHOLDER_PARTS.some((p) => squashed.includes(p))) {
    return "it is a placeholder";
  }
  if (token.length < ADMIN_TOKEN_MIN_LENGTH) return `it is shorter than ${ADMIN_TOKEN_MIN_LENGTH} characters`;
  if (new Set(token).size < 8) return "it has too little variety (fewer than 8 different characters)";
  if (/(.{3,12})\1\1/.test(token)) return "it repeats a short pattern";
  let steps = 0;
  for (let i = 1; i < token.length; i++) if (Math.abs(token.charCodeAt(i) - token.charCodeAt(i - 1)) <= 1) steps++;
  if (steps * 2 > token.length - 1) return "it is mostly a sequence";
  return null;
}

/**
 * Reads the environment. Refuses to start with a guessable ADMIN_TOKEN (adminTokenProblem). In demo mode a missing or
 * weak token is replaced by a random one for this run, printed once through `out`, so the dashboard still works.
 */
export function loadConfig(env: Record<string, string | undefined> = process.env, out: (line: string) => void = (l) => console.log(l)): Config {
  const cfg = ConfigSchema.parse(env);
  // Kepil holds other people's money (custodial): it runs on testnet only.
  if (cfg.NETWORK === "mainnet" && cfg.ESCROW_ENABLED) {
    throw new Error("ESCROW_ENABLED=1 is refused with NETWORK=mainnet: Kepil escrow is custodial and runs on testnet only. Set ESCROW_ENABLED=0 for mainnet.");
  }
  // Anthropic, OpenRouter and OpenAI keys start with sk-; Overpay's do not. Never send one to the wrong company.
  if (cfg.OVERPAY_TOKEN.startsWith("sk-")) {
    throw new Error("OVERPAY_TOKEN holds another service's key (sk-...). Put an OpenAI key in OPENAI_API_KEY and leave OVERPAY_TOKEN for the Overpay key.");
  }
  const problem = adminTokenProblem(cfg.ADMIN_TOKEN);
  if (problem && !cfg.DEMO_MODE) {
    // No "or use DEMO_MODE=1" here: demo mode seeds demo data and must never run with a real bot or real money.
    throw new Error(`ADMIN_TOKEN is refused: ${problem}. Set ADMIN_TOKEN to ${ADMIN_TOKEN_MIN_LENGTH} or more random characters ` +
      "(for example the output of `openssl rand -base64 32`).");
  }
  if (problem) {
    cfg.ADMIN_TOKEN = randomBytes(24).toString("base64url");
    out(`ADMIN_TOKEN is not usable (${problem}). Demo mode generated one for this run only: ${cfg.ADMIN_TOKEN}`);
  }
  return cfg;
}

/** Config for tests and demo: every external service faked, demo-length windows. */
export function testConfig(over: Partial<Config> = {}): Config {
  return {
    ...ConfigSchema.parse({ DEMO_MODE: "1", ESCROW_ENABLED: "1", ADMIN_TOKEN: "test-admin-token-123456" }),
    ESCROW_SPEND_CONFS: 1,
    FUND_NOTIFY_CONFS: 1, // like ESCROW_SPEND_CONFS: tests mine one block; deals.security.test.ts sets 3
    ...over,
  };
}

export function reminderOffsets(cfg: Config): number[] {
  return cfg.REMINDER_OFFSETS_SEC.split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0)
    .sort((a, b) => b - a);
}
