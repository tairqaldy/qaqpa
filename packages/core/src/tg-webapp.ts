// Telegram Mini App launch data (initData): checks that Telegram signed it for this bot, and reads the few fields we use.
// Algorithm: https://core.telegram.org/bots/webapps, "Validating data received via the Mini App":
//   data_check_string = every received field except `hash`, as key=value with the decoded value, sorted by key, joined by "\n"
//   secret_key        = HMAC-SHA256(key "WebAppData", message bot_token)
//   valid             = hex(HMAC-SHA256(key secret_key, message data_check_string)) == hash
// `signature` (Bot API 8.0, for third parties that check with Telegram's Ed25519 key) stays in the string: the bot-token
// check covers "all received fields". This is the spec's reading, not yet checked against initData from a real client
// (scripts/tg-initdata.ts check settles it).
// Pure: node:crypto only, no logging. initData is a credential: never log it, its hash or the user in it.
import { createHmac, timingSafeEqual } from "node:crypto";

/** Public on purpose (anyone can sign with it): accepted only in demo mode with in-memory wallets (miniapp.ts miniAppKey). */
export const DEMO_TG_KEY = "0:qaqpa-demo-miniapp";
/** Longer initData is refused before any parsing or HMAC work. Real launch data is well under 1 KB. */
export const MAX_INIT_DATA_CHARS = 4096;
/** How far in the future auth_date may be (clock skew between Telegram and us). */
export const MAX_FUTURE_SEC = 60;

export interface TgWebAppUser { id: string; firstName: string; lastName?: string; username?: string; languageCode?: string }
export interface TgInitData { user: TgWebAppUser; authDate: number; startParam: string | null; queryId: string | null }
export type TgInitError = "missing" | "too_long" | "malformed" | "no_hash" | "bad_hash" | "expired" | "future" | "bad_user";

const KEY_RE = /^[a-z_]{1,64}$/;
const HASH_RE = /^[0-9a-f]{64}$/;
const AUTH_DATE_RE = /^\d{1,12}$/;
const LANG_RE = /^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{1,8})*$/;
const FIRST_NAME_MAX = 64;

/** secret_key = HMAC-SHA256 with the key "WebAppData" over the bot token. */
export function webAppSecretKey(botToken: string): Buffer {
  return createHmac("sha256", "WebAppData").update(botToken).digest();
}

/** Code-unit order, like Telegram's own sort (keys are [a-z_]). */
const byKey = ([a]: [string, string], [b]: [string, string]) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Every pair except `hash`, as key=value (decoded values), sorted by key, joined with "\n". Throws on a repeated key, and
 * on a value with a line break: the joined string could not tell it from two pairs, so signed pairs could be merged into
 * one value (a field silently dropped) and still pass. Real launch data never has one: Telegram's JSON escapes it, and
 * start_param, signature, query_id and the rest are single tokens.
 */
export function dataCheckString(params: URLSearchParams): string {
  const seen = new Set<string>();
  const pairs: [string, string][] = [];
  for (const [k, v] of params) {
    if (seen.has(k)) throw new Error("duplicate key in initData");
    if (v.includes("\n")) throw new Error("line break in an initData value");
    seen.add(k);
    if (k !== "hash") pairs.push([k, v]);
  }
  return pairs.sort(byKey).map(([k, v]) => `${k}=${v}`).join("\n");
}

function hashOf(dcs: string, botToken: string): Buffer {
  return createHmac("sha256", webAppSecretKey(botToken)).update(dcs).digest();
}

/** Raw initData (query string with `hash` last) signed with this bot token. For tests, the demo and scripts/tg-initdata.ts. */
export function signInitData(fields: Record<string, string>, botToken: string): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) if (k !== "hash") p.append(k, v);
  p.append("hash", hashOf(dataCheckString(p), botToken).toString("hex"));
  return p.toString();
}

const cut = (s: string, n: number) => Array.from(s).slice(0, n).join("");

function readUser(raw: string | null): TgWebAppUser | null {
  if (raw === null) return null;
  let u: unknown;
  try { u = JSON.parse(raw); } catch { return null; }
  if (typeof u !== "object" || u === null || Array.isArray(u)) return null;
  const o = u as Record<string, unknown>;
  const id = o.id;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) return null;
  if (typeof o.first_name !== "string") return null;
  const user: TgWebAppUser = { id: String(id), firstName: cut(o.first_name, FIRST_NAME_MAX) };
  // Only id, first name and language are read. Last name, username and photo are left where they are.
  if (typeof o.language_code === "string" && LANG_RE.test(o.language_code) && o.language_code.length <= 35) user.languageCode = o.language_code;
  return user;
}

/**
 * Checks raw initData (the X-Telegram-Init-Data header) in this order: present, ≤ MAX_INIT_DATA_CHARS, well formed (no
 * repeated key, no line break in a value, keys [a-z_]{1,64}, a lowercase 64-hex hash, an integer auth_date), the HMAC
 * (compared in constant time), auth_date not older than maxAgeSec and at most maxFutureSec ahead, and a user with a
 * positive safe-integer id and a first name. `now` in Unix seconds. Never throws.
 */
export function validateInitData(
  raw: string | undefined | null,
  o: { botToken: string; now: number; maxAgeSec: number; maxFutureSec?: number },
): { ok: true; data: TgInitData } | { ok: false; error: TgInitError } {
  if (raw === undefined || raw === null || raw === "") return { ok: false, error: "missing" };
  if (raw.length > MAX_INIT_DATA_CHARS) return { ok: false, error: "too_long" };
  if (!o.botToken) return { ok: false, error: "bad_hash" }; // no key, nothing can be valid

  let params: URLSearchParams;
  try { params = new URLSearchParams(raw); } catch { return { ok: false, error: "malformed" }; }
  let dcs: string;
  try { dcs = dataCheckString(params); } catch { return { ok: false, error: "malformed" }; }
  for (const k of params.keys()) if (!KEY_RE.test(k)) return { ok: false, error: "malformed" };
  const hash = params.get("hash");
  if (hash === null) return { ok: false, error: "no_hash" };
  if (!HASH_RE.test(hash)) return { ok: false, error: "malformed" };
  const authRaw = params.get("auth_date");
  if (authRaw === null || !AUTH_DATE_RE.test(authRaw)) return { ok: false, error: "malformed" };

  const given = Buffer.from(hash, "hex");
  const expected = hashOf(dcs, o.botToken);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, error: "bad_hash" };

  const authDate = Number(authRaw);
  if (o.now - authDate > o.maxAgeSec) return { ok: false, error: "expired" };
  if (authDate - o.now > (o.maxFutureSec ?? MAX_FUTURE_SEC)) return { ok: false, error: "future" };

  const user = readUser(params.get("user"));
  if (!user) return { ok: false, error: "bad_user" };
  return { ok: true, data: { user, authDate, startParam: params.get("start_param"), queryId: params.get("query_id") } };
}

/** What the API tells the client (TgAuthReason without stale_for_action, which the routes add for POSTs). */
export function authReason(e: TgInitError): "missing" | "invalid" | "expired" | "too_long" {
  return e === "missing" || e === "too_long" || e === "expired" ? e : "invalid";
}
