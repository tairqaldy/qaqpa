import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { migrateReports } from "./reports.ts";

export type Db = DatabaseSync;
type Param = null | number | bigint | string;

const SCHEMA = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");

/** Opens (or creates) the database and applies the schema. ":memory:" for tests. */
export function openDb(path: string): Db {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

// ---------------------------------------------------------------- migrations
// CREATE TABLE IF NOT EXISTS never adds a column to a database made by an older schema.sql. These steps run at
// every start, check before they change anything, only add columns and indexes, and never delete a row.
function migrate(db: Db): void {
  const dealCols = all<{ name: string }>(db, "PRAGMA table_info(deals)").map((c) => c.name);
  if (!dealCols.includes("invite_code")) {
    try { db.exec("ALTER TABLE deals ADD COLUMN invite_code TEXT"); } catch (e) {
      if (!/duplicate column/i.test(String((e as Error).message))) throw e; // another process added it first
    }
  }
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS deals_invite_code ON deals(invite_code)");
  const receiptCols = all<{ name: string }>(db, "PRAGMA table_info(receipts)").map((c) => c.name);
  const addReceiptColumn = (name: string, ddl: string) => {
    if (receiptCols.includes(name)) return;
    try { db.exec(`ALTER TABLE receipts ADD COLUMN ${name} ${ddl}`); } catch (e) {
      if (!/duplicate column/i.test(String((e as Error).message))) throw e; // another process added it first
    }
  };
  // 1 = paid before this database existed, found by its first full-history poll (receipts.ts); never income here.
  addReceiptColumn("historical", "INTEGER NOT NULL DEFAULT 0");
  // The note's value pool as zecd lists it; rows from before the column get it from receipts.ts backfillPools.
  addReceiptColumn("pool", "TEXT");
  // Transparent inputs of the paying transaction (receipts.ts checkTransparentInputs); NULL = not checked yet.
  addReceiptColumn("transparent_in", "INTEGER");
  // Whether an applied pass payment renewed its pass (passes.ts applyReceipt); rows from before it stay NULL and the
  // ledger estimates them (ledger.ts incomeItems).
  addReceiptColumn("renewal", "INTEGER");
  migrateDealInvites(db);
  migrateReports(db);
  installTag(db);
  recordCreatedAt(db);
}

/**
 * kv "created_at": when this database began (Unix seconds), so receipts.ts can tell a payment made before it existed.
 * Set once: a new, empty database takes the current time; an older one that never stored it (made before this key, with
 * or without an install tag) takes its earliest stored timestamp.
 */
function recordCreatedAt(db: Db): void {
  if (kvGet(db, "created_at") !== null) return;
  const first = one<{ t: number | null }>(db,
    `SELECT MIN(t) AS t FROM (SELECT MIN(created_at) AS t FROM plans UNION ALL SELECT MIN(created_at) FROM passes
       UNION ALL SELECT MIN(created_at) FROM deals UNION ALL SELECT MIN(ts) FROM events UNION ALL SELECT MIN(seen_at) FROM receipts)`)?.t;
  run(db, "INSERT OR IGNORE INTO kv(key, value) VALUES ('created_at', ?)", String(first ?? Math.floor(Date.now() / 1000)));
}

/** Unix seconds when this database began (kv "created_at", set by openDb). */
export function dbCreatedAt(db: Db): number {
  return Number(kvGet(db, "created_at") ?? 0);
}

// ---------------------------------------------------------------- install identity and address indexes
/**
 * Six hex characters made once per database. Payout memos carry it ("Kepil 1 release #a1b2c3"), so a wallet kept
 * across a database reset never mistakes another install's "Kepil 1 release" for this one's. A database restored from
 * a backup or copied keeps its tag: that is right for the deals it holds (their payouts are found again) and leaves the
 * deals made after the backup to the address and amount check in deals.ts.
 */
export function installTag(db: Db): string {
  const t = kvGet(db, "install_tag");
  if (t) return t;
  run(db, "INSERT OR IGNORE INTO kv(key, value) VALUES ('install_tag', ?)", randomBytes(3).toString("hex"));
  return kvGet(db, "install_tag")!;
}

/** Wallet receipts farther than this above ADDRESS_INDEX_OFFSET are not ours (another wallet's diversified address). */
const INDEX_SPAN = 1_000_000;
/** Room left above another database's highest paid index for the addresses it handed out that nobody paid yet. */
const FOREIGN_GAP = 1000;

const ownTable = (wallet: "watch" | "escrow") => (wallet === "watch" ? "passes" : "deals");
const floorKey = (wallet: "watch" | "escrow") => `addr_floor:${wallet}`;
function seenIndex(db: Db, wallet: "watch" | "escrow", offset: number): number {
  return one<{ m: number | null }>(db, "SELECT MAX(addr_index) AS m FROM receipts WHERE wallet = ? AND addr_index > ? AND addr_index <= ?",
    wallet, offset, offset + INDEX_SPAN)?.m ?? 0;
}

/**
 * Next address index for a pass (watch wallet) or a deal (escrow wallet): above every index this database handed out,
 * every index the wallet was paid at, and the floor recordAddressFloor stored. zecd keeps no list of the addresses it
 * derived, so a payment is the only trace an old index leaves; after a database reset those payments come back from
 * the first, full-history poll as receipts with no owner. The caller makes sure that poll has run first. Payments
 * above our own indexes mean another database used this wallet: its unpaid addresses left no trace, so we start
 * FOREIGN_GAP above its highest paid one.
 */
export function nextAddressIndex(db: Db, wallet: "watch" | "escrow", offset: number): number {
  const own = one<{ m: number | null }>(db, `SELECT MAX(addr_index) AS m FROM ${ownTable(wallet)}`)?.m ?? 0;
  const seen = seenIndex(db, wallet, offset);
  const floor = Number(kvGet(db, floorKey(wallet)) ?? 0);
  const top = Math.max(own, offset, floor);
  return seen > top ? seen + FOREIGN_GAP + 1 : top + 1;
}

/**
 * Called by the first, full-history poll of a wallet (no cursor yet). The rule:
 * - The wallet has history (any receive entry, whatever its index or state, or any sent note) and this database has
 *   handed out no address on it yet: another database used this wallet, and the addresses it handed out that nobody
 *   paid left no trace, even when none was paid at all. New indexes start above max(highest paid index, offset) +
 *   FOREIGN_GAP; that floor goes into kv "addr_floor:<wallet>" once, so it stays the same across restarts.
 * - A wallet with no history at all keeps starting at offset + 1: zecd cannot tell it from a wallet whose old
 *   addresses were handed out and never paid (it keeps no list of derived addresses). After a reset on such a wallet
 *   the operator raises ADDRESS_INDEX_OFFSET.
 * - The floor comes only from what the wallet shows, so a database whose addresses nobody paid leaves the next one the
 *   same floor: a second reset hands out its unpaid indexes again. The operator raises ADDRESS_INDEX_OFFSET above the
 *   last pass or deal number of the database being dropped (docs/deploy.md, section 5).
 * - A database that already has its own passes or deals (a cursor cleared by hand) keeps its own rows as the floor.
 * A new install (no install tag before this boot) always reaches this through its first poll, since passes.ts and
 * deals.ts poll before they pick an index. Returns the floor stored, or null.
 */
export function recordAddressFloor(db: Db, wallet: "watch" | "escrow", offset: number, walletHasHistory: boolean): number | null {
  if (!walletHasHistory || kvGet(db, floorKey(wallet)) !== null) return null;
  if ((one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${ownTable(wallet)}`)?.n ?? 0) > 0) return null;
  const floor = Math.max(seenIndex(db, wallet, offset), offset) + FOREIGN_GAP;
  kvSet(db, floorKey(wallet), String(floor));
  return floor;
}

const FINAL_DEAL_STATUSES = ["cancelled", "expired", "released", "refunded"];

/**
 * Deals made before invite codes sent the creator the other side's own token as the share link, so the creator
 * could act for that side over HTTP. Each such row gets an invite code, and the other side gets a new token: the
 * copy the creator holds stops working. The creator's own token does not change.
 * - The other side already opened the link (its Telegram id is bound): the old link becomes the invite code, so it
 *   keeps working for that account only, and that account is sent its new page link if the deal is still running.
 * - Nobody opened it yet: the old link stops working. While the deal is still an open offer, the creator is sent
 *   a new link for the other side. A side accepted on the web without Telegram cannot be told apart from the
 *   creator, so it keeps its address and the timers but loses its page; the event note marks it for the operator.
 * Idempotent: only rows with no invite code are touched, and each gets one.
 */
function migrateDealInvites(db: Db): void {
  const rows = all<{ id: number; created_by: string; seller_token: string; buyer_token: string; seller_tg_id: string | null; buyer_tg_id: string | null; seller_accepted: number; buyer_accepted: number; status: string }>(db,
    "SELECT id, created_by, seller_token, buyer_token, seller_tg_id, buyer_tg_id, seller_accepted, buyer_accepted, status FROM deals WHERE invite_code IS NULL");
  if (rows.length === 0) return;
  const newToken = () => randomBytes(16).toString("base64url"); // same strength as common.ts newToken (no import: common.ts imports this file)
  const now = Math.floor(Date.now() / 1000);
  const outbox = (kind: string, payload: Record<string, unknown>) =>
    run(db, "INSERT INTO outbox(kind, payload, created_at) VALUES (?, ?, ?)", kind, JSON.stringify(payload), now);
  tx(db, () => {
    for (const r of rows) {
      const other = r.created_by === "buyer" ? "seller" : "buyer";
      const claimed = (other === "seller" ? r.seller_tg_id : r.buyer_tg_id) !== null;
      const otherAccepted = (other === "seller" ? r.seller_accepted : r.buyer_accepted) === 1;
      const oldToken = other === "seller" ? r.seller_token : r.buyer_token;
      const changed = run(db, `UPDATE deals SET invite_code = ?, ${other}_token = ? WHERE id = ? AND invite_code IS NULL`,
        claimed ? oldToken : newToken(), newToken(), r.id).changes === 1;
      if (!changed) continue;
      const open = !FINAL_DEAL_STATUSES.includes(r.status);
      if (claimed && open) outbox("deal_relinked", { dealId: r.id, role: other });
      else if (!claimed && r.status === "offered" && !otherAccepted) outbox("deal_invite", { dealId: r.id });
      const note = claimed ? "claimed" : otherAccepted && open ? "accepted_without_telegram" : "unclaimed";
      run(db, "INSERT INTO events(ts, type, deal_id, data) VALUES (?, 'invite_migrated', ?, ?)", now, r.id, JSON.stringify({ note }));
    }
  });
}

/**
 * Ids of the deals the invite migration marked "accepted_without_telegram": that side kept its address and the timers
 * but lost its page link, and only the operator can reach it. `openOnly`: only those not yet in a final status.
 */
export function dealsAcceptedWithoutTelegram(db: Db, opts: { openOnly?: boolean } = {}): number[] {
  const open = opts.openOnly ? ` AND d.status NOT IN (${FINAL_DEAL_STATUSES.map(() => "?").join(",")})` : "";
  return all<{ id: number }>(db,
    `SELECT DISTINCT d.id AS id FROM events e JOIN deals d ON d.id = e.deal_id
     WHERE e.type = 'invite_migrated' AND json_extract(e.data, '$.note') = 'accepted_without_telegram'${open} ORDER BY d.id`,
    ...(opts.openOnly ? FINAL_DEAL_STATUSES : [])).map((r) => r.id);
}

/** Startup report for the operator: one warning listing the open deals above, deal ids only (no tokens, no addresses). */
export function reportDealsAcceptedWithoutTelegram(db: Db, log: { warn(msg: string, data?: Record<string, unknown>): void }): number[] {
  const ids = dealsAcceptedWithoutTelegram(db, { openOnly: true });
  if (ids.length > 0) {
    log.warn("invite migration: these open deals had a side accepted on the web without Telegram; it lost its page link, reach it through the operator", { dealIds: ids });
  }
  return ids;
}

let depth = 0;
/** Runs fn in one transaction (nested calls join the outer one). Throws roll everything back. */
export function tx<T>(db: Db, fn: () => T): T {
  if (depth > 0) return fn();
  db.exec("BEGIN IMMEDIATE");
  depth++;
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  } finally {
    depth--;
  }
}

/** Small typed helpers. Rows come back as plain objects; integers as JS numbers (all our values are < 2^53). */
export function one<T>(db: Db, sql: string, ...params: Param[]): T | undefined {
  return db.prepare(sql).get(...params) as T | undefined;
}
export function all<T>(db: Db, sql: string, ...params: Param[]): T[] {
  return db.prepare(sql).all(...params) as T[];
}
export function run(db: Db, sql: string, ...params: Param[]): { changes: number; lastId: number } {
  const r = db.prepare(sql).run(...params);
  return { changes: Number(r.changes), lastId: Number(r.lastInsertRowid) };
}

export function kvGet(db: Db, key: string): string | null {
  return one<{ value: string }>(db, "SELECT value FROM kv WHERE key = ?", key)?.value ?? null;
}
export function kvSet(db: Db, key: string, value: string): void {
  run(db, "INSERT INTO kv(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, value);
}
