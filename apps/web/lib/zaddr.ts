// Zcash address format check that runs only in the browser (the /start tutorial's "check your address").
// Nothing here makes a request: the address is never sent anywhere.
//
// For a Unified Address (ZIP-316) it does what a wallet does before showing "valid":
//   1. Bech32m checksum over the whole string (catches typos and cut-off copies),
//   2. 5-bit → 8-bit regrouping with zero padding,
//   3. F4Jumble⁻¹ (BLAKE2b with ZIP-316 personalisation) and the 16-byte HRP padding check,
//   4. the receiver list (typecode, length), so we can say which pools the address can receive in.
// The same steps as packages/core/src/deals.ts `unifiedReceivers`, written for the browser (no Buffer,
// no node:crypto): BLAKE2b is a small BigInt implementation, fast enough for one address.
// Other address kinds (transparent, Sapling, TEX, mainnet) are recognised by prefix to give a useful hint.

export type ZNetwork = "testnet" | "mainnet";

/** Receiver typecodes (ZIP-316). */
export type Receiver = "orchard" | "sapling" | "transparent" | "unknown";

export type AddressCheck =
  | { ok: true; kind: "unified"; network: ZNetwork; receivers: Receiver[]; address: string }
  | { ok: false; reason: AddressProblem; network?: ZNetwork };

export type AddressProblem =
  | "empty"
  | "wrong-network" // a valid-looking address for the other network (u1… on a testnet page)
  | "transparent" // t1…, t3…, tm…, t2…: works, but not shielded
  | "sapling" // zs1…, ztestsapling1…: shielded, but the faucet and this guide want the Unified Address
  | "tex" // tex1…, textest1…: transparent-source-only address
  | "mixed-case"
  | "bad-char" // a character that can't be in this kind of address (often O, I, 1 or b from a misread)
  | "too-short"
  | "checksum" // the last characters don't match: a typo or a cut-off copy
  | "malformed" // checksum fine, but the inside is not a Unified Address
  | "unknown";

const HRP: Record<ZNetwork, string> = { testnet: "utest", mainnet: "u" };
const BECH32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const BECH32M_CONST = 0x2bc830a3;

/**
 * Check `input` as an address for `expected` (default testnet). Accepts a pasted `zcash:` payment link
 * and ignores spaces and line breaks (wallets and chats sometimes wrap long addresses).
 */
export function checkAddress(input: string, expected: ZNetwork = "testnet"): AddressCheck {
  let s = input.replace(/\s+/g, "");
  // A ZIP-321 link: zcash:<address>?amount=…  (or zcash:?address=…)
  const uri = /^zcash:([^?]*)(?:\?(.*))?$/i.exec(s);
  if (uri) {
    s = uri[1] || new URLSearchParams(uri[2] ?? "").get("address") || "";
  }
  if (!s) return { ok: false, reason: "empty" };
  const lower = s.toLowerCase();
  const other: ZNetwork = expected === "testnet" ? "mainnet" : "testnet";

  // Prefix hints, most specific first.
  if (lower.startsWith("textest1")) return { ok: false, reason: "tex", network: "testnet" };
  if (lower.startsWith("tex1")) return { ok: false, reason: "tex", network: "mainnet" };
  if (lower.startsWith("ztestsapling1")) return { ok: false, reason: "sapling", network: "testnet" };
  if (lower.startsWith("zs1")) return { ok: false, reason: "sapling", network: "mainnet" };
  if (/^t[123mnq]/i.test(s) && !lower.startsWith("utest")) {
    const net: ZNetwork = /^t[1-3]/i.test(s) ? "mainnet" : "testnet";
    return { ok: false, reason: "transparent", network: net };
  }

  let net: ZNetwork | null = null;
  if (lower.startsWith(HRP.testnet + "1")) net = "testnet";
  else if (lower.startsWith(HRP.mainnet + "1")) net = "mainnet";
  if (!net) return { ok: false, reason: "unknown" };

  // An address for the other network: the fix is the wallet's network switch, whatever else is wrong.
  if (net !== expected) return { ok: false, reason: "wrong-network", network: other };
  if (s !== lower && s !== s.toUpperCase()) return { ok: false, reason: "mixed-case", network: net };
  const result = decodeUnified(lower, HRP[net]);
  if (!result.ok) return { ok: false, reason: result.reason, network: net };
  return { ok: true, kind: "unified", network: net, receivers: result.receivers, address: lower };
}

type Decoded = { ok: true; receivers: Receiver[] } | { ok: false; reason: "bad-char" | "too-short" | "checksum" | "malformed" };

function decodeUnified(address: string, hrp: string): Decoded {
  if (address.length > 2000) return { ok: false, reason: "malformed" };
  // Shortest real UA: one Orchard receiver (43 bytes) + 2 header bytes + 16 padding = 61 bytes = 98 chars + 6 checksum.
  if (address.length - hrp.length - 1 < 104) return { ok: false, reason: "too-short" };
  const data: number[] = [];
  for (const c of address.slice(hrp.length + 1)) {
    const v = BECH32.indexOf(c);
    if (v < 0) return { ok: false, reason: "bad-char" };
    data.push(v);
  }
  if (!polymodOk(hrp, data)) return { ok: false, reason: "checksum" };

  const bytes: number[] = [];
  let acc = 0;
  let bits = 0;
  for (const v of data.slice(0, -6)) {
    acc = (acc << 5) | v;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((acc >>> bits) & 0xff);
    }
    acc &= (1 << bits) - 1;
  }
  if (bits >= 5 || acc !== 0 || bytes.length < 48) return { ok: false, reason: "malformed" };

  const raw = f4jumbleInv(Uint8Array.from(bytes));
  const end = raw.length - 16;
  for (let i = 0; i < 16; i++) {
    const want = i < hrp.length ? hrp.charCodeAt(i) : 0;
    if (raw[end + i] !== want) return { ok: false, reason: "malformed" };
  }

  const receivers: Receiver[] = [];
  let p = 0;
  const compactSize = (): number | null => {
    if (p >= end) return null;
    const b = raw[p++];
    if (b < 0xfd) return b;
    if (b === 0xff) return null;
    const n = b === 0xfd ? 2 : 4;
    if (p + n > end) return null;
    let x = 0;
    for (let i = n - 1; i >= 0; i--) x = x * 256 + raw[p + i];
    p += n;
    return x < (n === 2 ? 0xfd : 0x10000) ? null : x;
  };
  while (p < end) {
    const type = compactSize();
    const len = compactSize();
    if (type === null || len === null || p + len > end) return { ok: false, reason: "malformed" };
    receivers.push(type === 3 ? "orchard" : type === 2 ? "sapling" : type === 0 || type === 1 ? "transparent" : "unknown");
    p += len;
  }
  if (receivers.length === 0) return { ok: false, reason: "malformed" };
  return { ok: true, receivers };
}

function polymodOk(hrp: string, data: number[]): boolean {
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  const values = [...[...hrp].map((c) => c.charCodeAt(0) >> 5), 0, ...[...hrp].map((c) => c.charCodeAt(0) & 31), ...data];
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= GEN[i];
  }
  return chk >>> 0 === BECH32M_CONST;
}

// ---------- F4Jumble⁻¹ (ZIP-316)

function f4jumbleInv(m: Uint8Array): Uint8Array {
  const pers = (tag: string, a: number, b: number, c: number) => {
    const out = new Uint8Array(16);
    for (let i = 0; i < tag.length; i++) out[i] = tag.charCodeAt(i);
    out[13] = a;
    out[14] = b;
    out[15] = c;
    return out;
  };
  const xorInto = (a: Uint8Array, b: Uint8Array) => {
    for (let i = 0; i < b.length; i++) a[i] ^= b[i];
  };
  const l = Math.min(64, Math.floor(m.length / 2));
  const left = m.slice(0, l);
  const right = m.slice(l);
  const hRound = (i: number) => xorInto(left, blake2b(right, left.length, pers("UA_F4Jumble_H", i, 0, 0)));
  const gRound = (i: number) => {
    for (let j = 0; j * 64 < right.length; j++) {
      const h = blake2b(left, 64, pers("UA_F4Jumble_G", i, j & 0xff, j >> 8));
      xorInto(right.subarray(j * 64), h.subarray(0, Math.min(64, right.length - j * 64)));
    }
  };
  hRound(1);
  gRound(1);
  hRound(0);
  gRound(0);
  const out = new Uint8Array(m.length);
  out.set(left, 0);
  out.set(right, l);
  return out;
}

// ---------- BLAKE2b (RFC 7693) with a 16-byte personalisation, BigInt words

const M64 = (BigInt(1) << BigInt(64)) - BigInt(1);
const IV = [
  "6a09e667f3bcc908",
  "bb67ae8584caa73b",
  "3c6ef372fe94f82b",
  "a54ff53a5f1d36f1",
  "510e527fade682d1",
  "9b05688c2b3e6c1f",
  "1f83d9abfb41bd6b",
  "5be0cd19137e2179",
].map((h) => BigInt("0x" + h));
const SIGMA = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
  [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4],
  [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8],
  [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13],
  [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
  [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11],
  [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10],
  [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5],
  [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0],
];
const EIGHT = BigInt(8);

function rotr(x: bigint, n: number): bigint {
  return ((x >> BigInt(n)) | (x << BigInt(64 - n))) & M64;
}

function le64(b: Uint8Array, o: number): bigint {
  let x = BigInt(0);
  for (let i = 7; i >= 0; i--) x = (x << EIGHT) | BigInt(b[o + i] ?? 0);
  return x;
}

function compress(h: bigint[], block: Uint8Array, t: number, last: boolean) {
  const v = [...h, ...IV];
  v[12] ^= BigInt(t);
  if (last) v[14] ^= M64;
  const m: bigint[] = [];
  for (let i = 0; i < 16; i++) m.push(le64(block, i * 8));
  const g = (a: number, b: number, c: number, d: number, x: bigint, y: bigint) => {
    v[a] = (v[a] + v[b] + x) & M64;
    v[d] = rotr(v[d] ^ v[a], 32);
    v[c] = (v[c] + v[d]) & M64;
    v[b] = rotr(v[b] ^ v[c], 24);
    v[a] = (v[a] + v[b] + y) & M64;
    v[d] = rotr(v[d] ^ v[a], 16);
    v[c] = (v[c] + v[d]) & M64;
    v[b] = rotr(v[b] ^ v[c], 63);
  };
  for (let r = 0; r < 12; r++) {
    const s = SIGMA[r % 10];
    g(0, 4, 8, 12, m[s[0]], m[s[1]]);
    g(1, 5, 9, 13, m[s[2]], m[s[3]]);
    g(2, 6, 10, 14, m[s[4]], m[s[5]]);
    g(3, 7, 11, 15, m[s[6]], m[s[7]]);
    g(0, 5, 10, 15, m[s[8]], m[s[9]]);
    g(1, 6, 11, 12, m[s[10]], m[s[11]]);
    g(2, 7, 8, 13, m[s[12]], m[s[13]]);
    g(3, 4, 9, 14, m[s[14]], m[s[15]]);
  }
  for (let i = 0; i < 8; i++) h[i] ^= v[i] ^ v[i + 8];
}

/** BLAKE2b with no key, `outLen` 1..64 bytes and an optional 16-byte personalisation. Exported for tests. */
export function blake2b(input: Uint8Array, outLen: number, personal?: Uint8Array): Uint8Array {
  const h = IV.slice();
  h[0] ^= BigInt(0x01010000 ^ outLen);
  if (personal) {
    h[6] ^= le64(personal, 0);
    h[7] ^= le64(personal, 8);
  }
  const blocks = Math.max(1, Math.ceil(input.length / 128));
  for (let i = 0; i < blocks; i++) {
    const last = i === blocks - 1;
    const block = new Uint8Array(128);
    block.set(input.subarray(i * 128, (i + 1) * 128));
    compress(h, block, last ? input.length : (i + 1) * 128, last);
  }
  const out = new Uint8Array(outLen);
  for (let i = 0; i < outLen; i++) out[i] = Number((h[i >> 3] >> BigInt((i & 7) * 8)) & BigInt(0xff));
  return out;
}
