// Telegram Mini App initData: Telegram's check (https://core.telegram.org/bots/webapps) on fixed vectors, and every way
// a launch string can be wrong. Vectors: .loop/web/miniapp-spec.md §4.5 (fake token, never a real one).
import { describe, expect, it } from "vitest";
import {
  DEMO_TG_KEY, MAX_INIT_DATA_CHARS, authReason, dataCheckString, signInitData, validateInitData, webAppSecretKey,
} from "../src/tg-webapp.ts";

const TOKEN = "123:fake-bot-token-for-qaqpa-tests";
const NOW = 1797674400; // makeTestKit's start
const DAY = 86400;
const opts = { botToken: TOKEN, now: NOW, maxAgeSec: DAY };

const USER_JSON = '{"id":100002,"first_name":"Aru","last_name":"Test","username":"aru_test","language_code":"kk","allows_write_to_pm":true}';
const A = "auth_date=1797674400&query_id=AAHtestQueryId0001&user=%7B%22id%22%3A100002%2C%22first_name%22%3A%22Aru%22%2C%22last_name%22%3A%22Test%22%2C%22username%22%3A%22aru_test%22%2C%22language_code%22%3A%22kk%22%2C%22allows_write_to_pm%22%3Atrue%7D&hash=363255217fecafd4d08f1e1c11d1e551df13391a51719914fa51d5ff073b355a";
const B_HASH = "163b62c5e240637b86051fb1413d6c436c2723afc79e06186cfc7fe6dd74143b";
const B_EXTRA = { signature: "dGVzdC1zaWduYXR1cmUtbm90LXJlYWw", chat_instance: "-1234567890123456789", chat_type: "sender", start_param: "p_1042" };

/** A's pairs plus B's extra fields, with B's hash. */
function vectorB(): string {
  const p = new URLSearchParams(A);
  p.delete("hash");
  for (const [k, v] of Object.entries(B_EXTRA)) p.append(k, v);
  p.append("hash", B_HASH);
  return p.toString();
}
const fields = (over: Record<string, string> = {}) => ({ auth_date: String(NOW), query_id: "AAHtestQueryId0001", user: USER_JSON, ...over });
const signed = (over: Record<string, string> = {}, token = TOKEN) => signInitData(fields(over), token);
const errorOf = (raw: string | null | undefined, o = opts) => { const r = validateInitData(raw, o); return r.ok ? "ok" : r.error; };

describe("tg-webapp: the spec's vectors", () => {
  it("webAppSecretKey is HMAC-SHA256(key WebAppData, bot token)", () => {
    expect(webAppSecretKey(TOKEN).toString("hex")).toBe("85744c5bf55149de7ebb7f7a6099d61e62fae5c9ce398817638e73e8a2fcac34");
    expect(webAppSecretKey(DEMO_TG_KEY).toString("hex")).toBe("b41657af0d540ba93aa3fe4d5da404f0f2c4455c16e666e5fa1908563ee987fc");
  });

  it("A is valid and reads only the id, first name and language", () => {
    const r = validateInitData(A, opts);
    expect(r).toEqual({ ok: true, data: { user: { id: "100002", firstName: "Aru", languageCode: "kk" }, authDate: NOW, startParam: null, queryId: "AAHtestQueryId0001" } });
  });

  it("B (signature, chat and start_param) is valid: signature stays in the data-check-string", () => {
    const r = validateInitData(vectorB(), opts);
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.data.user.id).toBe("100002"); expect(r.data.startParam).toBe("p_1042"); }
  });

  it("B without its signature pair is bad_hash", () => {
    const p = new URLSearchParams(vectorB());
    p.delete("signature");
    expect(errorOf(p.toString())).toBe("bad_hash");
  });

  it("the pairs in any order are still valid", () => {
    const pairs = vectorB().split("&");
    expect(errorOf([...pairs].reverse().join("&"))).toBe("ok");
    expect(errorOf([pairs[3], pairs[0], pairs[6], pairs[2], pairs[5], pairs[1], pairs[4], pairs[7]].join("&"))).toBe("ok");
  });

  it("signInitData round-trips and reproduces A's hash", () => {
    expect(signInitData(fields(), TOKEN)).toBe(A);
    const r = validateInitData(signed({ start_param: "d_7" }), opts);
    expect(r.ok && r.data.startParam).toBe("d_7");
  });

  it("dataCheckString sorts, keeps signature, drops hash and refuses a repeated key", () => {
    expect(dataCheckString(new URLSearchParams("b=2&signature=s&a=1&hash=x"))).toBe("a=1\nb=2\nsignature=s");
    expect(() => dataCheckString(new URLSearchParams("a=1&a=2"))).toThrow();
  });
});

describe("tg-webapp: what is refused", () => {
  it("one changed character in user is bad_hash; so is the user id moved to another account", () => {
    expect(errorOf(A.replace("Aru", "Arv"))).toBe("bad_hash");
    expect(errorOf(A.replace("100002", "100001"))).toBe("bad_hash");
  });

  it("signed with another token is bad_hash; the demo key does not pass a real token's check", () => {
    expect(errorOf(signed({}, "456:another-token"))).toBe("bad_hash");
    expect(errorOf(signed({}, DEMO_TG_KEY))).toBe("bad_hash");
    expect(errorOf(signed({}, DEMO_TG_KEY), { ...opts, botToken: DEMO_TG_KEY })).toBe("ok");
    expect(errorOf(A, { ...opts, botToken: "" })).toBe("bad_hash");
  });

  it("an uppercase or short hash is malformed; no hash is no_hash", () => {
    expect(errorOf(A.replace(/hash=([0-9a-f]+)/, (_m, h: string) => `hash=${h.toUpperCase()}`))).toBe("malformed");
    expect(errorOf(A.replace(/hash=[0-9a-f]+/, "hash=abc"))).toBe("malformed");
    expect(errorOf(A.replace(/&hash=[0-9a-f]+/, ""))).toBe("no_hash");
  });

  it("empty or absent is missing; over 4096 characters is too_long before any parsing", () => {
    expect(errorOf("")).toBe("missing");
    expect(errorOf(undefined)).toBe("missing");
    expect(errorOf(null)).toBe("missing");
    expect(errorOf("x".repeat(MAX_INIT_DATA_CHARS + 1))).toBe("too_long");
    expect(errorOf(`${A}&pad=${"a".repeat(MAX_INIT_DATA_CHARS)}`)).toBe("too_long");
    expect(errorOf("a=1".padEnd(MAX_INIT_DATA_CHARS, "1"))).toBe("no_hash"); // exactly 4096 is parsed
  });

  it("a value with a line break is malformed: signed pairs cannot be merged to drop a field (MA-6)", () => {
    // The data-check-string of "signature=c2ln\nstart_param=p_1042" as one value equals that of the two pairs, so the
    // HMAC alone would accept it and start_param would vanish. Refused before the HMAC.
    const raw = signed({ signature: "c2ln", start_param: "p_1042" });
    expect(validateInitData(raw, opts)).toMatchObject({ ok: true, data: { startParam: "p_1042" } });
    const merged = new URLSearchParams(raw);
    merged.set("signature", "c2ln\nstart_param=p_1042");
    merged.delete("start_param");
    expect(errorOf(merged.toString())).toBe("malformed");
    // Absorbing user (it sorts last) or the pair after auth_date: refused the same way.
    const absorbed = new URLSearchParams(signed({ start_param: "p_1042" }));
    absorbed.set("start_param", `p_1042\nuser=${absorbed.get("user")}`);
    absorbed.delete("user");
    expect(errorOf(absorbed.toString())).toBe("malformed");
    const q = new URLSearchParams(A);
    q.set("auth_date", `${NOW}\nquery_id=AAHtestQueryId0001`);
    q.delete("query_id");
    expect(errorOf(q.toString())).toBe("malformed");
    // An escaped newline inside the user JSON is fine (that is how Telegram sends one); signInitData refuses a raw one.
    expect(errorOf(signed({ user: '{"id":100002,"first_name":"A\\nru"}' }))).toBe("ok");
    expect(() => dataCheckString(new URLSearchParams("a=1%0Ab%3D2"))).toThrow();
    expect(() => signInitData({ auth_date: String(NOW), start_param: "x\ny" }, TOKEN)).toThrow();
  });

  it("a repeated key or a key outside [a-z_] is malformed", () => {
    expect(errorOf(`user=${encodeURIComponent(USER_JSON)}&${A}`)).toBe("malformed");
    expect(errorOf(`${A}&Auth=1`)).toBe("malformed");
    expect(errorOf(`${A}&=1`)).toBe("malformed");
    expect(errorOf(`${A}&a1=1`)).toBe("malformed");
  });

  it("auth_date: 86400 s old is valid, 86401 expired; 60 s ahead valid, 61 future; not an integer malformed", () => {
    expect(errorOf(signed({ auth_date: String(NOW - DAY) }))).toBe("ok");
    expect(errorOf(signed({ auth_date: String(NOW - DAY - 1) }))).toBe("expired");
    expect(errorOf(signed({ auth_date: String(NOW + 60) }))).toBe("ok");
    expect(errorOf(signed({ auth_date: String(NOW + 61) }))).toBe("future");
    for (const bad of ["abc", "1.5", "-1", "", "1e9", "1797674400 "]) expect(errorOf(signed({ auth_date: bad })), bad).toBe("malformed");
    expect(errorOf(signInitData({ query_id: "q", user: USER_JSON }, TOKEN))).toBe("malformed"); // no auth_date at all
  });

  it("user: broken JSON, a bad id or no first name is bad_user, even when signed", () => {
    const users = ["{", "null", "[]", '"x"', '{"first_name":"Aru"}', '{"id":"100002","first_name":"Aru"}',
      '{"id":0,"first_name":"Aru"}', '{"id":-1,"first_name":"Aru"}', '{"id":1.5,"first_name":"Aru"}',
      `{"id":${2 ** 53},"first_name":"Aru"}`, '{"id":100002}', '{"id":100002,"first_name":7}'];
    for (const u of users) expect(errorOf(signed({ user: u })), u).toBe("bad_user");
    expect(errorOf(signInitData({ auth_date: String(NOW) }, TOKEN))).toBe("bad_user"); // no user field
  });

  it("first name is cut to 64 characters, an odd language code is dropped", () => {
    const long = "Ә".repeat(80);
    const r = validateInitData(signed({ user: JSON.stringify({ id: 7, first_name: long, language_code: "<b>" }) }), opts);
    expect(r.ok && r.data.user).toEqual({ id: "7", firstName: "Ә".repeat(64) });
  });

  it("authReason maps every error to what the API tells the client", () => {
    expect(authReason("missing")).toBe("missing");
    expect(authReason("too_long")).toBe("too_long");
    expect(authReason("expired")).toBe("expired");
    for (const e of ["malformed", "no_hash", "bad_hash", "future", "bad_user"] as const) expect(authReason(e)).toBe("invalid");
  });
});
