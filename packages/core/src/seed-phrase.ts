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
