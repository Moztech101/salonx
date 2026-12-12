import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mainDb, searchDb } from './d1-shim';

const fresh = () => {
  const db = mainDb('seed/demo.sql').raw;
  db.exec(`INSERT INTO users (id, firebase_uid, display_name, role) VALUES ('u1','f1','Owner','user'), ('m1','f2','Mod','moderator')`);
  db.exec(`INSERT INTO claims (id, business_id, claimant_id, relationship, contact_phone) VALUES ('c1','biz_demo1','u1','owner','+23200000009')`);
  return db;
};

test('integrity and foreign keys are clean; demo search data loads', () => {
  const db = mainDb('seed/demo.sql').raw;
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
  assert.equal((db.prepare('PRAGMA integrity_check').get() as any).integrity_check, 'ok');
  assert.equal((searchDb('seed/demo_search.sql').raw.prepare(`SELECT count(*) n FROM listing_search WHERE listing_search MATCH 'gara'`).get() as any).n, 1);
});

test('no management rights without an approved claim; revoking removes them', () => {
  const db = fresh();
  const grant = `INSERT INTO business_members (business_id, user_id, role, claim_id) VALUES ('biz_demo1','u1','owner','c1')`;
  assert.throws(() => db.exec(grant), /approved claim/);
  db.exec(`UPDATE claims SET status='approved', method='site_visit', reviewed_by='m1', decided_at=1 WHERE id='c1'`);
  db.exec(grant);
  db.exec(`UPDATE claims SET status='revoked' WHERE id='c1'`);
  assert.equal((db.prepare('SELECT status FROM business_members').get() as any).status, 'revoked');
  assert.throws(() => db.exec(`UPDATE business_members SET status='active'`), /approved claim/);
});

test('database rules reject bad data', () => {
  const db = fresh();
  const bad: [string, string][] = [
    ['self approval', `UPDATE claims SET status='approved', method='other', reviewed_by='u1' WHERE id='c1'`],
    ['second open claim', `INSERT INTO claims (id, business_id, claimant_id, relationship, contact_phone) VALUES ('c2','biz_demo1','u1','owner','x')`],
    ['swapped coordinates', `UPDATE business_locations SET lat=-13.2, lng=8.4 WHERE id='loc_demo1'`],
    ['no pin and no landmark', `UPDATE business_locations SET lat=NULL, lng=NULL, landmark='  ' WHERE id='loc_demo1'`],
    ['second primary location', `INSERT INTO business_locations (id, business_id, is_primary, area_id, landmark) VALUES ('l9','biz_demo1',1,'bo','x')`],
    ['merged without target', `UPDATE businesses SET listing_status='merged' WHERE id='biz_demo1'`],
    ['public evidence', `INSERT INTO media (id, purpose, storage_key, mime, bytes, visibility) VALUES ('x','claim_evidence','k','image/jpeg',1,'public')`],
    ['unknown business', `INSERT INTO follows (user_id, business_id) VALUES ('u1','nope')`],
  ];
  for (const [label, sql] of bad) assert.throws(() => db.exec(sql), /constraint/i, label);
});

test('audit history cannot be edited or erased', () => {
  const db = fresh();
  db.exec(`INSERT INTO audit_events (action, entity_type, entity_id) VALUES ('a','b','c')`);
  assert.throws(() => db.exec(`UPDATE audit_events SET action='z'`), /cannot be changed/);
  assert.throws(() => db.exec('DELETE FROM audit_events'), /cannot be deleted/);
});

test('hot queries use indexes instead of reading whole tables', () => {
  const db = fresh();
  const plan = (sql: string) => db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all().map((r: any) => r.detail).join(' | ');
  const hot = [
    `SELECT * FROM businesses WHERE slug='x'`,
    `SELECT id FROM businesses WHERE listing_status='published' ORDER BY updated_at DESC, id LIMIT 12`,
    `SELECT * FROM business_contacts WHERE business_id='x'`,
    `SELECT * FROM business_contacts WHERE value_normalized='x'`,
    `SELECT * FROM sessions WHERE token_hash='x'`,
    `SELECT * FROM business_updates WHERE status='published' ORDER BY published_at DESC LIMIT 8`,
    `SELECT * FROM submissions WHERE status='pending' ORDER BY created_at`,
  ];
  for (const sql of hot) assert.doesNotMatch(plan(sql), /SCAN \w+(?! USING)(\s*\||$)/, `${sql} -> ${plan(sql)}`);
});

test('the notification feed starts from the user\'s follows, not from every update', () => {
  const db = fresh();
  const steps = db.prepare(`EXPLAIN QUERY PLAN SELECT p.id FROM follows f CROSS JOIN business_updates p
    ON p.business_id=f.business_id AND p.status='published' AND p.published_at >= f.created_at
    WHERE f.user_id='x' ORDER BY p.published_at DESC LIMIT 30`).all().map((r: any) => r.detail as string);
  assert.match(steps[0]!, /SEARCH f USING PRIMARY KEY \(user_id=\?\)/);
  assert.match(steps[1]!, /idx_updates_business/);
});
