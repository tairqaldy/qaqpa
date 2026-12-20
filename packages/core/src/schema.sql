-- Qaqpa schema. Money is integer zat (1 ZEC = 1e8) and tiyn (1 KZT = 100). Times are Unix seconds, UTC.
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  chat_id TEXT NOT NULL,                 -- Telegram channel id, e.g. -100123
  invite_link TEXT,                      -- join-request link made by the bot
  price_tiyn INTEGER NOT NULL,           -- per period
  period_sec INTEGER,                    -- NULL = lifetime
  grace_sec INTEGER NOT NULL DEFAULT 0,
  max_periods INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS passes (
  id INTEGER PRIMARY KEY,
  plan_id INTEGER NOT NULL REFERENCES plans(id),
  addr_index INTEGER UNIQUE NOT NULL,    -- >= ADDRESS_INDEX_OFFSET; also the pass number people see
  address TEXT NOT NULL,                 -- z_getaddressforaccount [0,["orchard"],addr_index] on the watch wallet
  token TEXT UNIQUE NOT NULL,            -- opens /p/<token>; kept so the bot can resend the link
  tg_user_id TEXT, tg_user_chat_id TEXT, -- forgotten when the pass expires
  join_request_pending INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,                  -- awaiting|seen|partial|active|grace|expired
  expires_at INTEGER,                    -- NULL while unpaid, and for lifetime passes
  credit_tiyn INTEGER NOT NULL DEFAULT 0,
  reminders_sent TEXT NOT NULL DEFAULT '', -- comma list of offsets already sent for the current expires_at
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS quotes (
  id INTEGER PRIMARY KEY,
  pass_id INTEGER NOT NULL REFERENCES passes(id),
  periods INTEGER NOT NULL DEFAULT 1,
  zat INTEGER NOT NULL,
  price_tiyn INTEGER NOT NULL,           -- total for `periods`
  zec_usd_micros INTEGER NOT NULL,
  usd_kzt_micros INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS deals (
  id INTEGER PRIMARY KEY,
  seller_token TEXT UNIQUE NOT NULL,
  buyer_token TEXT UNIQUE NOT NULL,
  kind TEXT NOT NULL,                    -- tg_channel | service | tg_username
  terms_json TEXT NOT NULL,              -- DealTerms, confirmed by both sides
  asset_ref TEXT,                        -- "@channel"
  asset_chat_id TEXT,                    -- resolved channel id
  asset_snapshot TEXT,                   -- JSON DealAssetDTO at pre-check
  price_zat INTEGER NOT NULL,
  fee_zat INTEGER NOT NULL,
  price_tiyn_info INTEGER,
  created_by TEXT NOT NULL,              -- buyer | seller
  seller_tg_id TEXT, buyer_tg_id TEXT,
  seller_accepted INTEGER NOT NULL DEFAULT 0, buyer_accepted INTEGER NOT NULL DEFAULT 0,
  seller_payout_ua TEXT, buyer_refund_ua TEXT,
  addr_index INTEGER UNIQUE NOT NULL,    -- in the escrow wallet
  address TEXT NOT NULL,
  status TEXT NOT NULL,
  funded_zat INTEGER NOT NULL DEFAULT 0,
  pay_by INTEGER, deliver_by INTEGER, accept_by INTEGER, delivered_at INTEGER,
  dispute_json TEXT,                     -- P1: both versions + AI summary
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  invite_code TEXT                       -- single-use share link for the side that did not create the deal (never a side token);
                                         -- added to older databases by db.ts migrate(), which also makes the unique index
);

CREATE TABLE IF NOT EXISTS deal_payouts (
  deal_id INTEGER PRIMARY KEY REFERENCES deals(id),  -- one payout per deal, enforced by the key
  kind TEXT NOT NULL,                    -- release | refund
  to_ua TEXT NOT NULL,
  zat INTEGER NOT NULL,
  surplus_to_ua TEXT, surplus_zat INTEGER NOT NULL DEFAULT 0,
  memo TEXT NOT NULL,
  opid TEXT, txid TEXT,
  status TEXT NOT NULL,                  -- pending | sending (claimed, send in flight) | sent | confirmed | failed (operator decides)
  error TEXT,
  simulated INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  confirmed_at INTEGER
);

CREATE TABLE IF NOT EXISTS receipts (
  wallet TEXT NOT NULL DEFAULT 'watch',  -- watch | escrow
  txid TEXT NOT NULL,
  vout INTEGER NOT NULL,
  addr_index INTEGER,
  pass_id INTEGER REFERENCES passes(id), -- NULL on the watch wallet = other income
  deal_id INTEGER REFERENCES deals(id),
  zat INTEGER NOT NULL,
  confirmations INTEGER NOT NULL,
  block_height INTEGER,
  seen_at INTEGER NOT NULL,
  mined_at INTEGER,
  memo TEXT,
  settle_tiyn INTEGER,                   -- value used for access
  value_tiyn INTEGER, zec_usd_micros INTEGER, usd_kzt_micros INTEGER, rate_date TEXT, rate_sources TEXT, rate_stale INTEGER,
  applied INTEGER NOT NULL DEFAULT 0,
  simulated INTEGER NOT NULL DEFAULT 0,
  historical INTEGER NOT NULL DEFAULT 0, -- 1 = paid before this database existed (receipts.ts first poll); never income
  pool TEXT,                             -- value pool zecd reports for the note ("ironwood"); NULL when it gave none
  transparent_in INTEGER,                -- transparent inputs of the tx: NULL not checked yet, -1 zecd could not tell, 0 none, n > 0 paid from a t-address
  renewal INTEGER,                       -- a pass payment once applied: 1 it renewed the pass (a "pass.renewed" event), 0 it did not; NULL otherwise
                                         -- (pool, transparent_in and renewal are added to older databases by db.ts migrate())
  PRIMARY KEY (wallet, txid, vout)
);
CREATE INDEX IF NOT EXISTS receipts_pass ON receipts(pass_id);
CREATE INDEX IF NOT EXISTS receipts_deal ON receipts(deal_id);

CREATE TABLE IF NOT EXISTS rates (
  date TEXT NOT NULL, pair TEXT NOT NULL,  -- pair: ZECUSD | USDKZT; date YYYY-MM-DD (the date asked for)
  value_micros INTEGER NOT NULL,
  source TEXT NOT NULL,                  -- e.g. "coingecko:history", "nbk:18.12.2026"
  fetched_at INTEGER NOT NULL,
  stale INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (date, pair)
);

CREATE TABLE IF NOT EXISTS ai_runs (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,                    -- esep | deal_terms | dispute_summary
  period_from TEXT, period_to TEXT, lang TEXT, regime TEXT,
  model TEXT, payload_sha256 TEXT, output_json TEXT,
  cost_cents INTEGER NOT NULL DEFAULT 0,
  simulated INTEGER NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS events (       -- audit trail, no personal data
  id INTEGER PRIMARY KEY,
  ts INTEGER NOT NULL,
  type TEXT NOT NULL,
  pass_id INTEGER, deal_id INTEGER,
  data TEXT
);

CREATE TABLE IF NOT EXISTS outbox (       -- Telegram side effects, delivered by the bot's notifier
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  payload TEXT NOT NULL,                 -- JSON; scrubbed to '{}' after delivery when it held Telegram ids
  created_at INTEGER NOT NULL,
  sent_at INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS outbox_pending ON outbox(sent_at) WHERE sent_at IS NULL;
