-- SaloneX main database, part 1: people, sessions, categories, areas.
-- Conventions: ids are TEXT, times are Unix seconds (INTEGER), booleans are 0/1.

CREATE TABLE users (
  id                       TEXT PRIMARY KEY,
  firebase_uid             TEXT NOT NULL UNIQUE,
  email                    TEXT,
  email_verified           INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0,1)),
  phone                    TEXT,
  display_name             TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 80),
  bio                      TEXT CHECK (length(bio) <= 300),
  role                     TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','moderator','admin')),
  status                   TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','deleted')),
  personalisation_enabled  INTEGER NOT NULL DEFAULT 1 CHECK (personalisation_enabled IN (0,1)),
  signals_reset_at         INTEGER,
  created_at               INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at               INTEGER NOT NULL DEFAULT (unixepoch())
);

-- Only a SHA-256 hash of the session token is stored, never the token itself.
CREATE TABLE sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at  INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expiry ON sessions(expires_at);

-- A category can have a parent, so new sub-categories need no schema change.
CREATE TABLE categories (
  id          TEXT PRIMARY KEY,
  parent_id   TEXT REFERENCES categories(id),
  name        TEXT NOT NULL,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1))
);
CREATE INDEX idx_categories_parent ON categories(parent_id, sort_order);

-- region > district > town > neighbourhood
CREATE TABLE areas (
  id         TEXT PRIMARY KEY,
  parent_id  TEXT REFERENCES areas(id),
  kind       TEXT NOT NULL CHECK (kind IN ('region','district','town','neighbourhood')),
  name       TEXT NOT NULL
);
CREATE INDEX idx_areas_parent ON areas(parent_id, name);

CREATE TABLE user_interests (
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id  TEXT NOT NULL REFERENCES categories(id),
  PRIMARY KEY (user_id, category_id)
) WITHOUT ROWID;
