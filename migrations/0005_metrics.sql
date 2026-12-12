-- Part 5: measurement (PRD section 11) and first-party signals (FR-050 to FR-052).

-- One counter row per business per day. No visitor identity is stored.
CREATE TABLE business_daily_stats (
  business_id  TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  day          TEXT NOT NULL,                        -- YYYY-MM-DD
  views        INTEGER NOT NULL DEFAULT 0,
  calls        INTEGER NOT NULL DEFAULT 0,
  whatsapp     INTEGER NOT NULL DEFAULT 0,
  directions   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (business_id, day)
) WITHOUT ROWID;

CREATE TABLE search_daily_stats (
  day           TEXT NOT NULL,
  query         TEXT NOT NULL,
  searches      INTEGER NOT NULL DEFAULT 0,
  zero_results  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, query)
) WITHOUT ROWID;

-- Written only for signed-in users with personalisation switched on.
CREATE TABLE user_signals (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  signal       TEXT NOT NULL CHECK (signal IN ('search','view','follow','save','contact')),
  category_id  TEXT NOT NULL REFERENCES categories(id),
  created_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_signals_user ON user_signals(user_id, created_at DESC);
