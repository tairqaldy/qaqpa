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

  OVERPAY_BASE_URL: str("https://overpay.com"),
  OVERPAY_TOKEN: str(""), // empty = FakeOverpay
  OVERPAY_MODEL: str("openai/gpt-5-mini"),
  OVERPAY_MAX_CENTS_PER_CALL: int(5),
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
  ESCROW_PAY_WINDOW_SEC: int(3600),
  ESCROW_ACCEPT_WINDOW_SEC: int(172800),
  ESCROW_SPEND_CONFS: int(10), // ZIP-315; zecd itself will not spend received notes earlier (checked on testnet). 3 only in demo mode with the in-memory wallet
  DATA_RETENTION_DAYS: int(30),

  POLL_INTERVAL_SEC: int(10),
});

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const cfg = ConfigSchema.parse(env);
  if (!cfg.DEMO_MODE && cfg.ADMIN_TOKEN.length < 16) {
    throw new Error("ADMIN_TOKEN must be at least 16 characters unless DEMO_MODE=1");
  }
  // Kepil holds other people's money (custodial): it runs on testnet only.
  if (cfg.NETWORK === "mainnet" && cfg.ESCROW_ENABLED) {
    throw new Error("ESCROW_ENABLED=1 is refused with NETWORK=mainnet: Kepil escrow is custodial and runs on testnet only. Set ESCROW_ENABLED=0 for mainnet.");
  }
  return cfg;
}

/** Config for tests and demo: every external service faked, demo-length windows. */
export function testConfig(over: Partial<Config> = {}): Config {
  return {
    ...ConfigSchema.parse({ DEMO_MODE: "1", ESCROW_ENABLED: "1", ADMIN_TOKEN: "test-admin-token-123456" }),
    ESCROW_SPEND_CONFS: 1,
    ...over,
  };
}

export function reminderOffsets(cfg: Config): number[] {
  return cfg.REMINDER_OFFSETS_SEC.split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0)
    .sort((a, b) => b - a);
}
