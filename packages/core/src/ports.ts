// The seams between the money logic and the outside world. Core code talks only to these
// interfaces; real implementations and in-memory fakes both implement them.
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";

export interface Clock { now(): number } // Unix seconds

export interface Logger {
  info(msg: string, data?: Record<string, unknown>): void;
  warn(msg: string, data?: Record<string, unknown>): void;
  error(msg: string, data?: Record<string, unknown>): void;
}

// ---------------------------------------------------------------- zecd (watch-only and escrow wallets)
export interface ZecdReceive {
  txid: string;
  vout: number;
  zat: number;
  confirmations: number;      // -1 expired from mempool, 0 mempool, n >= 1 mined
  addrIndex: number | null;   // diversifier_index of the receiving address
  memo: string | null;        // memoStr (ZIP-302 text) if any
  blockHeight: number | null;
  /** Block time, Unix seconds (listsinceblock `blocktime`, Bitcoin Core's field); absent when zecd leaves it out or unmined. */
  blockTime?: number | null;
  /** Value pool of the note as zecd reports it (listsinceblock `pool`: "ironwood" for every 19 Dec testnet payment,
   * docs/api-examples/ironwood); absent when zecd leaves it out. */
  pool?: string | null;
}

/** getblockchaininfo in zecd (src/rpc/blockchain.rs): `blocks` is the wallet's fully scanned height, `headers` the
 * backend's chain tip (zecd falls back to `blocks` while it knows no tip yet). Either null when zecd leaves it out.
 * `chain`: zecd's network name ("main", "test", "regtest"), for the startup network check (G22); null or absent when unknown. */
export interface ZecdChainInfo { scanned: number | null; tip: number | null; chain?: string | null }

export interface ZecdSendOutput { address: string; zat: number; memo: string }

/**
 * One outgoing note in the wallet's history. zecd's `address` is the single receiver it paid (for a unified address,
 * that receiver encoded alone) and its `amount` is the note's value without the fee; null when zecd leaves them out.
 */
export interface ZecdSentNote { txid: string; memo: string | null; address: string | null; zat: number | null }

export interface ZecdClient {
  /** z_getaddressforaccount [account, ["orchard"], index]. Deterministic per index. */
  addressAt(index: number): Promise<string>;
  /** listsinceblock(cursor, targetConfirmations): receive entries only. */
  listSinceBlock(cursor: string | null, targetConfirmations: number): Promise<{ receipts: ZecdReceive[]; lastblock: string }>;
  blockCount(): Promise<number>;
  /** True when zecd accepts the address for this network. */
  validateAddress(address: string): Promise<boolean>;
  // Spending (escrow wallet only):
  sendMany(outputs: ZecdSendOutput[]): Promise<{ opid: string }>;
  operationResult(opid: string): Promise<{ status: "queued" | "executing" | "success" | "failed"; txid: string | null; error: string | null }>;
  /** Confirmations of one of our own transactions; null if zecd doesn't know it. */
  txConfirmations(txid: string): Promise<number | null>;
  /** txid of an outgoing transaction that carries exactly this memo, or null (restart safety). */
  sentTxWithMemo(memo: string): Promise<string | null>;
  /** Every outgoing note in the wallet's whole history, with its memo, recipient and amount where zecd gives them. */
  sentNotes(): Promise<ZecdSentNote[]>;
  /** The address and, for a unified address, each of its receivers encoded alone: every form a sent note's address can take. */
  receiversOf(address: string): Promise<string[]>;
  spendableZat(): Promise<number>;
  /** Scanned height and chain tip, for the scan lag in /api/health. Optional: a client without it reports no lag. */
  chainInfo?(): Promise<ZecdChainInfo>;
  /**
   * Transparent inputs of a transaction (getrawtransaction verbose `vin`, coinbase entries left out): above 0 means a
   * transparent address paid into it, so that address and the amount it moved are public. null when zecd cannot tell
   * (unknown transaction, method missing). Optional.
   */
  transparentInputs?(txid: string): Promise<number | null>;
  readonly simulated: boolean;
}

// ---------------------------------------------------------------- Telegram
/** One of: url (opens a link), data (callback), copy (Telegram copies this text, ≤ 256 chars). */
/** webApp: an https link opened as a Mini App inside Telegram (private chats only). */
export interface TgButton { text: string; url?: string; data?: string; copy?: string; webApp?: string }

/** TelegramPort.removeMember's answer. */
export type RemoveResult = "removed" | "not_member" | "refused";

export interface TelegramPort {
  readonly simulated: boolean;
  botUsername(): string;
  /** DM or chat message. Returns false if Telegram refused (user never started the bot, blocked it, …). */
  sendMessage(chatId: string, text: string, opts?: { buttons?: TgButton[][]; html?: boolean }): Promise<boolean>;
  approveJoinRequest(chatId: string, userId: string): Promise<boolean>;
  declineJoinRequest(chatId: string, userId: string): Promise<boolean>;
  /** createChatInviteLink with creates_join_request: true. */
  createJoinRequestLink(chatId: string, name: string): Promise<string>;
  /** createChatInviteLink with member_limit 1 and an expiry. */
  createSingleUseInvite(chatId: string, expireAt: number): Promise<string>;
  /**
   * banChatMember(until now+60) then unbanChatMember(only_if_banned). "removed"; "not_member": nothing to remove (the
   * person already left, or is an admin or the owner, whom a bot cannot remove); "refused": Telegram said no (the bot
   * lost the Ban users right or was removed from the chat), so the caller keeps the ids and tries again later.
   * 429 and network errors throw.
   */
  removeMember(chatId: string, userId: string): Promise<RemoveResult>;
  /** getChat + getChatMemberCount for "@name" or a chat id; null if unknown or not visible to the bot.
   * type: "channel" | "supergroup" | …; joinByRequest: a public group routes new members through join requests. */
  getChatInfo(ref: string): Promise<{ id: string; title: string; username: string | null; members: number | null; type?: string; joinByRequest?: boolean } | null>;
  /** getChatMember: "member" (member, admin, owner, or restricted but in), "not_member" (left, kicked), null when
   * Telegram refused or the port cannot tell. Optional: a port without it never claims someone is in. */
  getMemberStatus?(chatId: string, userId: string): Promise<"member" | "not_member" | null>;
  /** From getChatAdministrators: the ChatMemberOwner's user id, and whether the bot itself is an admin. */
  getChatOwner(chatId: string): Promise<{ ownerId: string | null; botIsAdmin: boolean }>;
  /** From getChatAdministrators: every admin's user id; null when Telegram refused. Optional: a port without it makes the
   * G19 and BOT-6 check "unknown", never "no other admin" (deals.ts otherAdmins). The Bot API leaves other bots out of
   * this list, so a bot admin the seller kept is not seen here: the hand-over texts tell the buyer to dismiss bots too. */
  getChatAdminIds?(chatId: string): Promise<string[] | null>;
}

// ---------------------------------------------------------------- rates
export interface RateValue { micros: number; source: string; date: string; stale: boolean }

export interface RatesPort {
  /** Live ZEC/USD for quotes (CoinGecko simple/price), cached ≤ 60 s. */
  liveZecUsd(): Promise<RateValue>;
  /** Today's (or the latest) NBK USD/KZT for quotes. */
  liveUsdKzt(): Promise<RateValue>;
  /** ZEC/USD for a date YYYY-MM-DD (CoinGecko history). */
  zecUsdOn(date: string): Promise<RateValue>;
  /** NBK USD/KZT for a date; falls back up to 7 days to the latest published rate. */
  usdKztOn(date: string): Promise<RateValue>;
}

// ---------------------------------------------------------------- AI through Overpay
export interface AiCompletion { text: string; chargedCents: number; model: string; simulated: boolean }

export interface OverpayPort {
  readonly simulated: boolean;
  /** One inference call. `system` + `user` messages; returns the raw text (JSON when asked). */
  complete(p: { system: string; user: string; maxCents: number; kind: "esep" | "deal_terms" | "dispute_summary" | "assistant" }): Promise<AiCompletion>;
  /** Remaining Overpay credit in cents, or null if unknown. */
  creditCents(): Promise<number | null>;
}

// ---------------------------------------------------------------- the context every core function takes
export interface Ctx {
  cfg: Config;
  db: Db;
  clock: Clock;
  log: Logger;
  watch: ZecdClient;          // passes
  escrow: ZecdClient | null;  // deals; null when ESCROW_ENABLED=0
  tg: TelegramPort;
  rates: RatesPort;
  ai: OverpayPort;
  assistantAi?: OverpayPort;  // the bot's assistant when OPENAI_API_KEY is set (openai.ts); else `ai` answers
}

export const systemClock: Clock = { now: () => Math.floor(Date.now() / 1000) };

export const consoleLogger: Logger = {
  info: (m, d) => console.log(JSON.stringify({ level: "info", msg: m, ...d })),
  warn: (m, d) => console.warn(JSON.stringify({ level: "warn", msg: m, ...d })),
  error: (m, d) => console.error(JSON.stringify({ level: "error", msg: m, ...d })),
};
