// Stops a wallet's seed phrase before a text leaves for an AI: the assistant's messages, a deal's description, and the
// descriptions the assistant looks up. It lowers the risk and does not remove it: see what it misses below.
import { BIP39_EN } from "./bip39-en.ts";

/** The shortest seed phrase, and how many of any 12 words in a row must be on the BIP-39 list: one may be mistyped. */
const SEED_WORDS = 12;
const SEED_HITS = 11;

/**
 * An English BIP-39 seed phrase (12 to 24 words) anywhere in the text, in any case, with any spaces, numbers, line breaks
 * or punctuation between the words. Ordinary sentences pass: "the", "a", "to", "of", "is" and the like are not on the
 * list. Not caught: phrases in other languages, words cut to four letters, a phrase sent in pieces of under 11 words.
 */
export function looksLikeSeedPhrase(text: string): boolean {
  const words = text.normalize("NFKC").replace(/\p{Cf}/gu, "").toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
  let hits = 0;
  for (let i = 0; i < words.length; i++) {
    if (BIP39_EN.has(words[i]!)) hits++;
    if (i >= SEED_WORDS && BIP39_EN.has(words[i - SEED_WORDS]!)) hits--;
    if (i >= SEED_WORDS - 1 && hits >= SEED_HITS) return true;
  }
  return false;
}

/**
 * Private keys and access tokens. Money or an account goes with them, so like a seed phrase the text is stopped whole,
 * never trimmed and sent on. Only shapes with a clear prefix or length: a transaction ID (64 hex characters), an address
 * or a viewing key is not one of them (redactForAi cuts those out instead).
 */
const KEY_RES: readonly RegExp[] = [
  /\bsecret-extended-key-(?:main|test|regtest)1[0-9a-z]{20,}/i, // Sapling spending key (zcashd z_exportkey)
  /\bS[KT][1-9A-HJ-NP-Za-km-z]{50,}\b/, // Sprout spending key
  /\b[5KL9c][1-9A-HJ-NP-Za-km-z]{50,51}\b/, // transparent private key (WIF), mainnet and testnet
  /\b[xt]prv[1-9A-HJ-NP-Za-km-z]{100,}\b/, // BIP-32 extended private key
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/, // PEM private key
  /\bsk-(?:proj-|ant-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/, // OpenAI or Anthropic API key
  /\b\d{8,10}:AA[A-Za-z0-9_-]{33}\b/, // Telegram bot token
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/, // GitHub token
  /\bAKIA[0-9A-Z]{16}\b/, // AWS access key ID
];

/** A private key or an access token anywhere in the text (see KEY_RES). */
export function looksLikeSecretKey(text: string): boolean {
  const s = text.normalize("NFKC").replace(/\p{Cf}/gu, "");
  return KEY_RES.some((re) => re.test(s));
}

export type SecretKind = "seed" | "key";

/** What would stop a text before it goes to an AI: a seed phrase, a private key or token, or nothing. */
export function secretKind(text: string): SecretKind | null {
  if (looksLikeSeedPhrase(text)) return "seed";
  if (looksLikeSecretKey(text)) return "key";
  return null;
}
