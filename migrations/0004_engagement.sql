-- Part 4: updates, follows, saves, notifications.

CREATE TABLE business_updates (
  id            TEXT PRIMARY KEY,
  business_id   TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  author_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  body          TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 280),
  media_id      TEXT REFERENCES media(id) ON DELETE SET NULL,
  status        TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('pending','published','hidden','removed')),
  published_at  INTEGER,
  expires_at    INTEGER,
  created_at    INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK (status <> 'published' OR published_at IS NOT NULL)
);
CREATE INDEX idx_updates_business ON business_updates(business_id, status, published_at DESC);
CREATE INDEX idx_updates_explore ON business_updates(status, published_at DESC);

CREATE TABLE follows (
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  business_id  TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, business_id)
) WITHOUT ROWID;
CREATE INDEX idx_follows_business ON follows(business_id);

CREATE TABLE saved_items (
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  business_id  TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, business_id)
) WITHOUT ROWID;
CREATE INDEX idx_saved_business ON saved_items(business_id);

-- Personal messages only (decisions about your submission or claim).
-- Updates from followed businesses are NOT copied here: they are read by joining
-- follows with business_updates. One post then costs the same for 5 or 5,000 followers.
CREATE TABLE notifications (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type         TEXT NOT NULL CHECK (type IN ('submission_decision','claim_decision','report_resolved','system')),
  source_type  TEXT NOT NULL,
  source_id    TEXT NOT NULL,
  title        TEXT NOT NULL,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  read_at      INTEGER
);
CREATE INDEX idx_notifications_user ON notifications(user_id, created_at DESC);

CREATE TABLE notification_state (
  user_id          TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  updates_seen_at  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE notification_preferences (
  user_id           TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  followed_updates  INTEGER NOT NULL DEFAULT 1 CHECK (followed_updates IN (0,1))
);
