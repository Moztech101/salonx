-- Removes the demo rows from the search database.
DELETE FROM listing_search WHERE rowid IN (SELECT doc_id FROM search_docs WHERE business_id LIKE 'biz_demo%');
DELETE FROM search_docs WHERE business_id LIKE 'biz_demo%';
