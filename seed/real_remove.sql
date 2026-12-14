-- Removes every imported real business (ids beginning biz_real) from the main database.
DELETE FROM business_media WHERE business_id LIKE 'biz_real%';
DELETE FROM opening_hours WHERE location_id LIKE 'loc_real%';
DELETE FROM business_contacts WHERE business_id LIKE 'biz_real%';
DELETE FROM business_locations WHERE business_id LIKE 'biz_real%';
DELETE FROM businesses WHERE id LIKE 'biz_real%';
