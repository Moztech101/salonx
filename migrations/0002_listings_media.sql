-- Part 2: the public catalogue. Only moderator-approved businesses live here.
-- Pending suggestions stay in "submissions" (part 3).

CREATE TABLE businesses (
  id                   TEXT PRIMARY KEY,
  slug                 TEXT NOT NULL UNIQUE,
  name                 TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 120),
  name_normalized      TEXT NOT NULL,
  category_id          TEXT NOT NULL REFERENCES categories(id),
  description          TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
  -- Three separate questions (FR-025): is it visible? is the owner proven? is it open?
  listing_status       TEXT NOT NULL DEFAULT 'published'
                         CHECK (listing_status IN ('published','hidden','suspended','merged')),
  verification_status  TEXT NOT NULL DEFAULT 'unclaimed'
                         CHECK (verification_status IN ('unclaimed','claim_pending','verified','disputed')),
  presence_status      TEXT NOT NULL DEFAULT 'unknown'
                         CHECK (presence_status IN ('unknown','open','closed','by_appointment')),
  presence_set_at      INTEGER,
  attributes           TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(attributes)),
  merged_into_id       TEXT REFERENCES businesses(id),
  submitted_by         TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at           INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at           INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK ((listing_status = 'merged') = (merged_into_id IS NOT NULL)),
  CHECK (merged_into_id IS NULL OR merged_into_id <> id)
);
CREATE INDEX idx_businesses_browse ON businesses(listing_status, category_id, updated_at DESC, id);
CREATE INDEX idx_businesses_recent ON businesses(listing_status, updated_at DESC, id);
CREATE INDEX idx_businesses_name ON businesses(name_normalized);

-- One business, many branches. V1 creates one primary location.
CREATE TABLE business_locations (
  id            TEXT PRIMARY KEY,
  business_id   TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  branch_label  TEXT,
  is_primary    INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0,1)),
  area_id       TEXT NOT NULL REFERENCES areas(id),
  address_text  TEXT,
  landmark      TEXT,
  lat           REAL,
  lng           REAL,
  updated_at    INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK ((lat IS NULL) = (lng IS NULL)),
  -- A rough box around Sierra Leone. It catches swapped latitude and longitude.
  CHECK (lat IS NULL OR (lat BETWEEN 6.7 AND 10.1 AND lng BETWEEN -13.6 AND -10.2)),
  CHECK (lat IS NOT NULL OR length(trim(coalesce(landmark,''))) > 0)
);
CREATE UNIQUE INDEX idx_locations_one_primary ON business_locations(business_id) WHERE is_primary = 1;
CREATE INDEX idx_locations_business ON business_locations(business_id);
CREATE INDEX idx_locations_area ON business_locations(area_id, business_id);
CREATE INDEX idx_locations_geo ON business_locations(lat, lng);

CREATE TABLE business_contacts (
  id                TEXT PRIMARY KEY,
  business_id       TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  location_id       TEXT REFERENCES business_locations(id) ON DELETE CASCADE,
  kind              TEXT NOT NULL CHECK (kind IN ('phone','whatsapp','email','website','facebook','instagram')),
  value             TEXT NOT NULL,
  value_normalized  TEXT NOT NULL,
  is_public         INTEGER NOT NULL DEFAULT 1 CHECK (is_public IN (0,1)),
  UNIQUE (business_id, kind, value_normalized)
);
CREATE INDEX idx_contacts_value ON business_contacts(value_normalized);

-- Minutes after midnight. Freetown is UTC+0. Overnight opening = two rows.
CREATE TABLE opening_hours (
  location_id  TEXT NOT NULL REFERENCES business_locations(id) ON DELETE CASCADE,
  day_of_week  INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  opens_min    INTEGER NOT NULL CHECK (opens_min BETWEEN 0 AND 1439),
  closes_min   INTEGER NOT NULL CHECK (closes_min BETWEEN 1 AND 1440),
  PRIMARY KEY (location_id, day_of_week, opens_min),
  CHECK (closes_min > opens_min)
) WITHOUT ROWID;

-- Category-specific content (FR-015): menus, products, services, facilities, produce.
CREATE TABLE business_items (
  id            TEXT PRIMARY KEY,
  business_id   TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('menu','product','service','facility','produce')),
  name          TEXT NOT NULL,
  description   TEXT,
  price_minor   INTEGER CHECK (price_minor >= 0),   -- cents, never a decimal number
  currency      TEXT NOT NULL DEFAULT 'SLE',
  details       TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details)),
  is_available  INTEGER NOT NULL DEFAULT 1 CHECK (is_available IN (0,1)),
  sort_order    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_items_business ON business_items(business_id, kind, sort_order);

-- The database stores facts about a file; the bytes live in object storage.
CREATE TABLE media (
  id                TEXT PRIMARY KEY,
  owner_user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  upload_token_hash TEXT,               -- lets an anonymous uploader attach their own photo
  purpose           TEXT NOT NULL CHECK (purpose IN ('listing','update','avatar','claim_evidence')),
  storage_key       TEXT NOT NULL UNIQUE,
  thumb_key         TEXT,
  mime              TEXT NOT NULL CHECK (mime IN ('image/jpeg','image/webp','video/mp4')),
  bytes             INTEGER NOT NULL CHECK (bytes > 0),
  moderation_state  TEXT NOT NULL DEFAULT 'pending' CHECK (moderation_state IN ('pending','approved','rejected')),
  visibility        TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','private')),
  created_at        INTEGER NOT NULL DEFAULT (unixepoch()),
  moderated_at      INTEGER,            -- when a moderator last approved or rejected it
  deleted_at        INTEGER,
  CHECK (purpose <> 'claim_evidence' OR visibility = 'private')
);
CREATE INDEX idx_media_moderation ON media(moderation_state, created_at);

CREATE TABLE business_media (
  business_id  TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  media_id     TEXT NOT NULL REFERENCES media(id) ON DELETE CASCADE,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  is_cover     INTEGER NOT NULL DEFAULT 0 CHECK (is_cover IN (0,1)),
  PRIMARY KEY (business_id, media_id)
) WITHOUT ROWID;
CREATE UNIQUE INDEX idx_media_one_cover ON business_media(business_id) WHERE is_cover = 1;

ALTER TABLE users ADD COLUMN avatar_media_id TEXT REFERENCES media(id) ON DELETE SET NULL;
