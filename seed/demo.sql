-- FICTIONAL data for local testing only. Never run this against the live database.
INSERT INTO businesses (id, slug, name, name_normalized, category_id, description) VALUES ('biz_demo1','demo-cotton-tree-kitchen','Cotton Tree Kitchen (Demo)','cotton tree kitchen demo','food-dining','Fictional demo listing: rice, cassava leaf and juice.');
INSERT INTO business_locations (id, business_id, is_primary, area_id, landmark, lat, lng) VALUES ('loc_demo1','biz_demo1',1,'town-freetown','Opposite the demo roundabout',8.484,-13.234);
INSERT INTO business_contacts (id, business_id, kind, value, value_normalized) VALUES ('con_demo1','biz_demo1','phone','+23200000001','+23200000001');
INSERT INTO businesses (id, slug, name, name_normalized, category_id, description) VALUES ('biz_demo2','demo-bo-fabric-house','Bo Fabric House (Demo)','bo fabric house demo','fashion-beauty','Fictional demo listing: gara and country cloth.');
INSERT INTO business_locations (id, business_id, is_primary, area_id, landmark, lat, lng) VALUES ('loc_demo2','biz_demo2',1,'town-bo','Beside the demo market gate',7.964,-11.738);
INSERT INTO business_contacts (id, business_id, kind, value, value_normalized) VALUES ('con_demo2','biz_demo2','phone','+23200000002','+23200000002');
