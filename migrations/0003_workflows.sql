-- Part 3: submissions, claims, memberships, reports, audit trail, rate limits.

CREATE TABLE submissions (
  id                 TEXT PRIMARY KEY,
  kind               TEXT NOT NULL CHECK (kind IN ('new_listing','edit_suggestion')),
  business_id        TEXT REFERENCES businesses(id),
  submitter_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
  tracking_code      TEXT NOT NULL UNIQUE,
  payload            TEXT NOT NULL CHECK (json_valid(payload)),
  name_normalized    TEXT,
  phone_normalized   TEXT,
  status             TEXT NOT NULL DEFAULT 'pending'
                       CHECK (status IN ('pending','needs_info','approved','rejected','duplicate','withdrawn')),
  reviewed_by        TEXT REFERENCES users(id),
  review_note        TEXT,
  created_at         INTEGER NOT NULL DEFAULT (unixepoch()),
  decided_at         INTEGER,
  CHECK (kind = 'new_listing' OR business_id IS NOT NULL),
  CHECK (status IN ('pending','needs_info') OR decided_at IS NOT NULL)
);
CREATE INDEX idx_submissions_queue ON submissions(status, created_at);
CREATE INDEX idx_submissions_phone ON submissions(phone_normalized);
CREATE INDEX idx_submissions_name ON submissions(name_normalized);

CREATE TABLE submission_media (
  submission_id  TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  media_id       TEXT NOT NULL UNIQUE REFERENCES media(id) ON DELETE CASCADE,
  PRIMARY KEY (submission_id, media_id)
) WITHOUT ROWID;

CREATE TABLE claims (
  id             TEXT PRIMARY KEY,
  business_id    TEXT NOT NULL REFERENCES businesses(id),
  claimant_id    TEXT NOT NULL REFERENCES users(id),
  relationship   TEXT NOT NULL CHECK (relationship IN ('owner','manager','representative')),
  contact_phone  TEXT NOT NULL,
  statement      TEXT NOT NULL DEFAULT '',
  method         TEXT CHECK (method IN ('phone_callback','site_visit','document','other')),
  status         TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending','needs_info','approved','rejected','withdrawn','revoked')),
  reviewed_by    TEXT REFERENCES users(id),
  review_note    TEXT,
  created_at     INTEGER NOT NULL DEFAULT (unixepoch()),
  decided_at     INTEGER,
  CHECK (reviewed_by IS NULL OR reviewed_by <> claimant_id),              -- nobody approves themselves
  CHECK (status <> 'approved' OR (reviewed_by IS NOT NULL AND method IS NOT NULL))
);
CREATE UNIQUE INDEX idx_claims_one_open ON claims(business_id, claimant_id) WHERE status IN ('pending','needs_info');
CREATE INDEX idx_claims_queue ON claims(status, created_at);
CREATE INDEX idx_claims_claimant ON claims(claimant_id, created_at);

CREATE TABLE claim_evidence (
  id          TEXT PRIMARY KEY,
  claim_id    TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  media_id    TEXT REFERENCES media(id) ON DELETE SET NULL,
  note        TEXT,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_evidence_claim ON claim_evidence(claim_id);

-- Who may manage a business (FR-026).
CREATE TABLE business_members (
  business_id  TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role         TEXT NOT NULL CHECK (role IN ('owner','manager')),
  claim_id     TEXT NOT NULL REFERENCES claims(id),
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  created_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (business_id, user_id)
) WITHOUT ROWID;
CREATE INDEX idx_members_user ON business_members(user_id, status);

-- The database itself refuses management rights without an approved claim,
-- even if a bug in the app tries to grant them.
CREATE TRIGGER trg_member_insert_needs_claim BEFORE INSERT ON business_members
WHEN NOT EXISTS (SELECT 1 FROM claims c WHERE c.id = NEW.claim_id AND c.business_id = NEW.business_id
                 AND c.claimant_id = NEW.user_id AND c.status = 'approved')
BEGIN
  SELECT RAISE(ABORT, 'membership requires an approved claim');
END;

CREATE TRIGGER trg_member_update_needs_claim BEFORE UPDATE ON business_members
WHEN NEW.status = 'active' AND NOT EXISTS (SELECT 1 FROM claims c WHERE c.id = NEW.claim_id
                 AND c.business_id = NEW.business_id AND c.claimant_id = NEW.user_id AND c.status = 'approved')
BEGIN
  SELECT RAISE(ABORT, 'membership requires an approved claim');
END;

CREATE TRIGGER trg_claim_revoked AFTER UPDATE OF status ON claims
WHEN OLD.status = 'approved' AND NEW.status <> 'approved'
BEGIN
  UPDATE business_members SET status = 'revoked' WHERE claim_id = NEW.id;
END;

CREATE TABLE reports (
  id                TEXT PRIMARY KEY,
  business_id       TEXT NOT NULL REFERENCES businesses(id),
  target_type       TEXT NOT NULL CHECK (target_type IN ('business','update','media','location')),
  target_id         TEXT NOT NULL,
  reason            TEXT NOT NULL CHECK (reason IN
                      ('wrong_info','wrong_location','duplicate','impersonation','spam','harmful','closed','other')),
  details           TEXT NOT NULL DEFAULT '',
  reporter_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
  status            TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved','dismissed')),
  resolved_by       TEXT REFERENCES users(id),
  resolution        TEXT,
  created_at        INTEGER NOT NULL DEFAULT (unixepoch()),
  resolved_at       INTEGER
);
CREATE INDEX idx_reports_queue ON reports(status, created_at);

-- Append-only history. actor_user_id has no foreign key so history survives account deletion.
CREATE TABLE audit_events (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id  TEXT,
  action         TEXT NOT NULL,
  entity_type    TEXT NOT NULL,
  entity_id      TEXT NOT NULL,
  data           TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(data)),
  created_at     INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_audit_entity ON audit_events(entity_type, entity_id, id);

CREATE TRIGGER trg_audit_no_update BEFORE UPDATE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'audit events cannot be changed');
END;
CREATE TRIGGER trg_audit_no_delete BEFORE DELETE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'audit events cannot be deleted');
END;

-- Fixed-window counters. The key holds a hash, never a raw IP address.
CREATE TABLE rate_limits (
  bucket        TEXT NOT NULL,
  window_start  INTEGER NOT NULL,
  hits          INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (bucket, window_start)
) WITHOUT ROWID;
