-- Removes the imported real businesses from the search database.
DELETE FROM listing_search WHERE rowid IN (SELECT doc_id FROM search_docs WHERE business_id LIKE 'biz_real%');
DELETE FROM search_docs WHERE business_id LIKE 'biz_real%';
