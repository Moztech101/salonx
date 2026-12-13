-- Removes every demo listing (ids starting biz_demo) from the main database.
DELETE FROM business_media WHERE business_id LIKE 'biz_demo%';
DELETE FROM media WHERE id LIKE 'demo_img%';
DELETE FROM business_items WHERE business_id LIKE 'biz_demo%';
DELETE FROM opening_hours WHERE location_id LIKE 'loc_demo%';
DELETE FROM business_contacts WHERE business_id LIKE 'biz_demo%';
DELETE FROM business_locations WHERE business_id LIKE 'biz_demo%';
DELETE FROM businesses WHERE id LIKE 'biz_demo%';
