-- Clinic bot: everything lives in Cloudflare D1. Times are UTC milliseconds.

CREATE TABLE IF NOT EXISTS conversations (
  phone TEXT PRIMARY KEY,
  name TEXT DEFAULT '',
  messages TEXT DEFAULT '[]',
  created_at INTEGER,
  updated_at INTEGER,
  last_user_at INTEGER,
  bot_at INTEGER,
  human_until INTEGER,
  nudges INTEGER DEFAULT 0,
  campaign_id TEXT,              -- the last win-back/recall message this person got
  campaign_at INTEGER,
  context TEXT                   -- a one-off note for the model (reminder buttons, offers)
);

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,          -- pending | booked | confirmed | cancelled | no_show
  provider_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  service_name TEXT,
  resource TEXT,
  start_ms INTEGER NOT NULL,
  end_ms INTEGER NOT NULL,
  busy_end_ms INTEGER NOT NULL,  -- end + buffer: the provider is busy until then
  phone TEXT,
  name TEXT,
  source TEXT,                   -- bot | winback | recall | waitlist | owner | missed_call
  campaign_id TEXT,
  value INTEGER DEFAULT 0,
  notes TEXT,
  after_hours INTEGER DEFAULT 0,
  created_at INTEGER,
  confirmed_at INTEGER,
  cancelled_at INTEGER,
  cancel_reason TEXT,
  rescheduled_from TEXT,
  reminded_at INTEGER,
  reminded2_at INTEGER,
  aftercare_at INTEGER,
  review_at INTEGER,
  gcal_event_id TEXT
);
CREATE INDEX IF NOT EXISTS appt_provider_time ON appointments (provider_id, start_ms);
CREATE INDEX IF NOT EXISTS appt_resource_time ON appointments (resource, start_ms);
CREATE INDEX IF NOT EXISTS appt_phone ON appointments (phone, start_ms);
CREATE INDEX IF NOT EXISTS appt_time ON appointments (start_ms);
CREATE INDEX IF NOT EXISTS appt_created ON appointments (created_at);

-- Time the owner closed (vacation, a course, a private appointment). provider_id NULL = everyone.
CREATE TABLE IF NOT EXISTS blocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_id TEXT,
  start_ms INTEGER NOT NULL,
  end_ms INTEGER NOT NULL,
  note TEXT,
  gcal_event_id TEXT,
  created_at INTEGER
);
CREATE INDEX IF NOT EXISTS blocks_time ON blocks (start_ms, end_ms);

-- The clinic's customers: imported from its old system, plus everyone who books.
CREATE TABLE IF NOT EXISTS clients (
  phone TEXT PRIMARY KEY,
  name TEXT DEFAULT '',
  last_visit TEXT,               -- YYYY-MM-DD
  last_service TEXT,             -- free text from the import, or the service name
  last_service_id TEXT,
  visits INTEGER DEFAULT 0,
  source TEXT,                   -- import | bot
  imported_at INTEGER,
  opted_out INTEGER DEFAULT 0,
  opted_out_at INTEGER,
  marketing_at INTEGER,          -- last win-back/recall message
  review_asked_at INTEGER,
  invalid INTEGER DEFAULT 0      -- not on WhatsApp
);
CREATE INDEX IF NOT EXISTS clients_visit ON clients (last_visit);

CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,            -- winback | recall
  status TEXT NOT NULL,          -- draft | running | paused | done
  created_at INTEGER,
  started_at INTEGER,
  paused_reason TEXT,
  total INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS campaign_sends (
  campaign_id TEXT NOT NULL,
  phone TEXT NOT NULL,
  status TEXT NOT NULL,          -- queued | sent | failed | skipped
  params TEXT,                   -- JSON: what goes in the template
  queued_at INTEGER,
  sent_at INTEGER,
  error TEXT,
  replied_at INTEGER,
  opted_out INTEGER DEFAULT 0,
  appt_id TEXT,
  msg_id TEXT,                   -- WhatsApp message id, to match late delivery failures
  PRIMARY KEY (campaign_id, phone)
);
CREATE INDEX IF NOT EXISTS sends_status ON campaign_sends (campaign_id, status, queued_at);
CREATE INDEX IF NOT EXISTS sends_phone ON campaign_sends (phone, sent_at);
CREATE INDEX IF NOT EXISTS sends_sent ON campaign_sends (sent_at);
CREATE INDEX IF NOT EXISTS sends_msg ON campaign_sends (msg_id);

CREATE TABLE IF NOT EXISTS waitlist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,
  name TEXT,
  service_id TEXT NOT NULL,
  provider_id TEXT,
  from_day TEXT,
  to_day TEXT,
  part_of_day TEXT,              -- morning | noon | evening | any
  status TEXT NOT NULL,          -- active | booked | removed | expired
  notes TEXT,                    -- suitability answers for a first-time treatment
  created_at INTEGER
);
CREATE INDEX IF NOT EXISTS waitlist_status ON waitlist (status, service_id);

-- A cancellation outside the messaging window: offered to the waitlist when it opens.
CREATE TABLE IF NOT EXISTS freed_slots (
  appt_id TEXT PRIMARY KEY,
  provider_id TEXT,
  start_ms INTEGER NOT NULL,
  phone TEXT,
  created_at INTEGER,
  done INTEGER NOT NULL DEFAULT 0
);

-- A freed slot offered to people on the waitlist. The first "yes" books it.
CREATE TABLE IF NOT EXISTS offers (
  id TEXT PRIMARY KEY,
  waitlist_id INTEGER,
  phone TEXT NOT NULL,
  service_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  start_ms INTEGER NOT NULL,
  created_at INTEGER,
  expires_at INTEGER,
  status TEXT NOT NULL           -- open | taken | lost | declined | expired
);
CREATE INDEX IF NOT EXISTS offers_phone ON offers (phone, status);
CREATE INDEX IF NOT EXISTS offers_status ON offers (status, expires_at);

-- What happened, for the weekly ₪ report and the guarantee.
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  kind TEXT NOT NULL,
  phone TEXT,
  appt_id TEXT,
  value INTEGER DEFAULT 0,
  meta TEXT
);
CREATE INDEX IF NOT EXISTS events_ts ON events (ts, kind);
CREATE INDEX IF NOT EXISTS events_phone ON events (phone, kind, ts);

CREATE TABLE IF NOT EXISTS seen_messages (id TEXT PRIMARY KEY, ts INTEGER);
CREATE INDEX IF NOT EXISTS seen_ts ON seen_messages (ts);

CREATE TABLE IF NOT EXISTS usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER, phone TEXT, model TEXT,
  input INTEGER, output INTEGER, cache_read INTEGER, cache_write INTEGER, cost_micros INTEGER
);
CREATE INDEX IF NOT EXISTS usage_ts ON usage (ts);

CREATE TABLE IF NOT EXISTS errors (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, kind TEXT, detail TEXT);
CREATE INDEX IF NOT EXISTS errors_ts ON errors (ts);
CREATE TABLE IF NOT EXISTS alerts (kind TEXT PRIMARY KEY, ts INTEGER);
CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, ts INTEGER, value TEXT);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT, ts INTEGER);
-- Once-a-day / once-a-week jobs: the key is written before the job runs.
CREATE TABLE IF NOT EXISTS runs (key TEXT PRIMARY KEY, ts INTEGER);

CREATE TABLE IF NOT EXISTS missed_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT, ts INTEGER, status TEXT, reason TEXT, source TEXT
);
CREATE INDEX IF NOT EXISTS missed_phone ON missed_calls (phone, ts);
CREATE INDEX IF NOT EXISTS missed_status ON missed_calls (status, ts);
