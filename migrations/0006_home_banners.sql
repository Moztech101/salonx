-- Part 6: banners for the home page, managed by moderators (no code change needed to swap a picture).
-- An image is either an uploaded photo (media_id) or an https address on Wikimedia, whose licence
-- needs a credit line. Exactly one of the two must be set.
CREATE TABLE home_banners (
  id          TEXT PRIMARY KEY,
  media_id    TEXT REFERENCES media(id) ON DELETE SET NULL,
  image_url   TEXT,
  headline    TEXT NOT NULL DEFAULT '',
  subline     TEXT NOT NULL DEFAULT '',
  link        TEXT,
  credit      TEXT NOT NULL DEFAULT '',
  credit_url  TEXT,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK (media_id IS NOT NULL OR image_url IS NOT NULL)
);
CREATE INDEX idx_banners_order ON home_banners(is_active, sort_order);
