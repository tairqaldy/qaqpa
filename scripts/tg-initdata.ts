// Telegram Mini App launch data for local testing, and a check of real launch data.
//
//   node --import tsx scripts/tg-initdata.ts sign --user 100002 [--name Aru] [--lang kk] [--age 0] [--start p_1042]
//   pbpaste | node --env-file=.env --import tsx scripts/tg-initdata.ts check
//
// sign: prints raw initData for that Telegram user, signed with TELEGRAM_BOT_TOKEN from the environment when it is set,
// else with the public demo key (the server accepts that only in demo mode with in-memory wallets), and a /tg URL whose
// fragment carries it the way Telegram passes it to the Mini App (tgWebAppData=…). Paste the URL in a browser, or the raw
// string into the X-Telegram-Init-Data header with curl. Demo personas: 100001 creator and seller, 100002 subscriber and
// buyer, 100003 nobody.
// check: reads raw initData copied from a real client (Telegram.WebApp.initData in the console) on stdin and prints one
// line: "valid", "valid only without signature" (Telegram leaves `signature` out of the bot-token hash) or
// "invalid: <reason>". The age is not checked. This settles which reading of the docs matches real clients.
//
// It never prints the bot token. A string signed with the real token works as that Telegram account on this instance,
// like the token itself: keep it local.
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEMO_TG_KEY, signInitData, validateInitData } from "../packages/core/src/tg-webapp.ts";

const HELP = `usage:
  tg-initdata sign --user <telegram id> [--name <first name>] [--lang en|ru|kk] [--age <seconds>] [--start <start_param>]
  tg-initdata check   (raw initData on stdin)`;

export interface SignArgs { user: string; name: string; lang: string | null; age: number; start: string | null }

export function parseSignArgs(argv: string[]): SignArgs {
  const out: SignArgs = { user: "", name: "Aru", lang: null, age: 0, start: null };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]!;
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--")) throw new Error(`${flag} needs a value`);
    i++;
    if (flag === "--user") out.user = v;
    else if (flag === "--name") out.name = v;
    else if (flag === "--lang") out.lang = v;
    else if (flag === "--age") out.age = Number(v);
    else if (flag === "--start") out.start = v;
    else throw new Error(`unknown flag ${flag}`);
  }
  if (!/^[1-9]\d{0,15}$/.test(out.user) || !Number.isSafeInteger(Number(out.user))) throw new Error("--user must be a Telegram id (digits)");
  if (!Number.isSafeInteger(out.age)) throw new Error("--age must be whole seconds");
  if (out.start !== null && !/^[A-Za-z0-9_-]{1,64}$/.test(out.start)) throw new Error("--start: 1-64 of A-Z a-z 0-9 _ -");
  return out;
}

/** Raw initData and the /tg URL that carries it. `now` in Unix seconds. */
export function signCommand(a: SignArgs, env: Record<string, string | undefined>, now: number): { raw: string; url: string; key: "token" | "demo" } {
  const token = (env.TELEGRAM_BOT_TOKEN ?? "").trim();
  const user: Record<string, unknown> = { id: Number(a.user), first_name: a.name };
  if (a.lang) user.language_code = a.lang;
  const fields: Record<string, string> = { auth_date: String(now - a.age), query_id: `AAHlocal${a.user}`, user: JSON.stringify(user) };
  if (a.start) fields.start_param = a.start;
  const raw = signInitData(fields, token || DEMO_TG_KEY);
  const base = (env.PUBLIC_BASE_URL || "http://127.0.0.1:3100").replace(/\/+$/, "");
  const url = `${base}/tg#tgWebAppData=${encodeURIComponent(raw)}&tgWebAppVersion=8.0&tgWebAppPlatform=weba` +
    `&tgWebAppThemeParams=${encodeURIComponent('{"bg_color":"#0a0a0a"}')}`;
  return { raw, url, key: token ? "token" : "demo" };
}

/** One line about raw initData: valid, valid only without its signature pair, or invalid with the reason. */
export function checkCommand(raw: string, env: Record<string, string | undefined>, now: number): string {
  const key = (env.TELEGRAM_BOT_TOKEN ?? "").trim() || DEMO_TG_KEY;
  const o = { botToken: key, now, maxAgeSec: Number.MAX_SAFE_INTEGER };
  const r = validateInitData(raw.trim(), o);
  if (r.ok) return "valid";
  if (r.error === "bad_hash") {
    const p = new URLSearchParams(raw.trim());
    if (p.has("signature")) {
      p.delete("signature");
      if (validateInitData(p.toString(), o).ok) return "valid only without signature";
    }
  }
  return `invalid: ${r.error}`;
}

export async function main(argv: string[], env: Record<string, string | undefined>, log: (s: string) => void = console.log,
  readStdin: () => Promise<string> = stdin): Promise<number> {
  const now = Math.floor(Date.now() / 1000);
  const [cmd, ...rest] = argv;
  try {
    if (cmd === "sign") {
      const s = signCommand(parseSignArgs(rest), env, now);
      log(s.raw);
      log(s.url);
      log(s.key === "token" ? "(signed with TELEGRAM_BOT_TOKEN: works on this instance as that account; keep it local)" : "(signed with the public demo key: accepted only in demo mode)");
      return 0;
    }
    if (cmd === "check") {
      log(checkCommand(await readStdin(), env, now));
      return 0;
    }
  } catch (e) {
    log(`tg-initdata: ${(e as Error).message}\n\n${HELP}`);
    return 2;
  }
  log(HELP);
  return 2;
}

async function stdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

/** True when Node runs this file, however it was named: with or without `.ts`, or through a symlink. */
function isEntry(): boolean {
  const arg = process.argv[1];
  if (!arg) return false;
  const self = realpathSync(fileURLToPath(import.meta.url));
  for (const p of [arg, `${arg}.ts`]) { try { if (realpathSync(resolve(p)) === self) return true; } catch { /* next */ } }
  return false;
}

if (isEntry()) {
  main(process.argv.slice(2), process.env).then((code) => process.exit(code), (e) => { console.error((e as Error).message); process.exit(1); });
}
