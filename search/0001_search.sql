-- SEPARATE database (salonex-search). Everything here can be rebuilt from the main one.
-- Why separate: D1 cannot export a database that contains full-text (virtual) tables.

-- Maps a business id to the full-text row id, so updates do not scan the whole index.
CREATE TABLE search_docs (
  doc_id       INTEGER PRIMARY KEY,
  business_id  TEXT NOT NULL UNIQUE
);

CREATE VIRTUAL TABLE listing_search USING fts5(
  name, categories, keywords, area, landmark, description,
  category_id UNINDEXED, parent_category_id UNINDEXED, area_id UNINDEXED, district_id UNINDEXED,
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3'
);
