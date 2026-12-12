import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rankDuplicates } from '../src/shared/duplicates';
import { openState } from '../src/shared/hours';
import { normalizePhone, whatsappLink } from '../src/shared/phone';
import { normalizeName, toFtsQuery } from '../src/shared/text';
import { completeIntent, rememberIntent } from '../src/web/pendingIntent';
import { verifyIdToken } from '../src/worker/lib/firebase';
import { inspectImage } from '../src/worker/lib/images';
import { makeToken, testKeys } from './tokens';

test('Sierra Leone phone numbers normalise to one form', () => {
  for (const input of ['076 123456', '76123456', '+232 76 123456', '00232 76 123 456', '+232 076 123456', '232-76-123456']) {
    assert.equal(normalizePhone(input), '+23276123456', input);
  }
  for (const bad of ['12345', 'call me', '+232 7612', '076 12345678']) assert.equal(normalizePhone(bad), null, bad);
  assert.equal(whatsappLink('+23276123456'), 'https://wa.me/23276123456');
});

test('search text cannot inject query syntax', () => {
  assert.equal(toFtsQuery('rice" OR name:*'), '"rice"* AND "or"* AND "name"*');
  assert.equal(toFtsQuery('  *** '), null);
});

test('duplicates: same business found, far branch flagged, stranger ignored', () => {
  const probe = { nameNormalized: normalizeName('Mama Fatu Kitchen'), phones: ['+23276123456'], point: { lat: 8.484, lng: -13.234 } };
  const base = { source: 'listing' as const, categoryId: 'food-dining' };
  const matches = rankDuplicates(probe, [
    { ...base, id: 'same', name: "Mama Fatu's Kitchen", nameNormalized: normalizeName("Mama Fatu's Kitchen"), phones: [], point: { lat: 8.4841, lng: -13.2341 } },
    { ...base, id: 'branch', name: 'Mama Fatu Kitchen', nameNormalized: 'mama fatu kitchen', phones: ['+23277000000'], point: { lat: 7.96, lng: -11.74 } },
    { ...base, id: 'other', name: 'Kissy Hardware', nameNormalized: 'kissy hardware', phones: [], point: { lat: 8.47, lng: -13.19 } },
  ]);
  assert.deepEqual(matches.map((m) => m.id), ['same', 'branch']);
  assert.equal(matches[0]!.possibleBranch, false);
  assert.equal(matches[1]!.possibleBranch, true);
});

test('open state follows hours, and a manual switch expires', () => {
  const monday10 = Date.UTC(2026, 10, 30, 10, 0) / 1000;
  const hours = [{ day_of_week: 1, opens_min: 540, closes_min: 1020 }];
  assert.equal(openState(hours, 'unknown', null, monday10).state, 'open');
  assert.equal(openState(hours, 'closed', monday10 - 3600, monday10).state, 'closed');
  assert.equal(openState(hours, 'closed', monday10 - 90000, monday10).state, 'open');
  assert.equal(openState([], 'unknown', null, monday10).state, 'unknown');
});

test('photos with location metadata are detected', () => {
  const clean = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xda, 0, 2]);
  const exif = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 4, 0, 0, 0xff, 0xda, 0, 2]);
  assert.deepEqual(inspectImage(clean), { mime: 'image/jpeg', hasMetadata: false });
  assert.equal(inspectImage(exif)!.hasMetadata, true);
  assert.equal(inspectImage(new TextEncoder().encode('<svg onload=alert(1)>')), null);
});

test('a signed-out Follow is completed after sign-in', async () => {
  const data = new Map<string, string>();
  const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } };
  rememberIntent(store, { action: 'follow', businessId: 'biz_1', returnTo: '//evil.example' }, 0);
  const calls: string[] = [];
  assert.equal(await completeIntent(store, async () => false, 1), null);
  const done = await completeIntent(store, async (p) => { calls.push(p); return true; }, 2);
  assert.deepEqual(calls, ['/api/me/follows/biz_1']);
  assert.equal(done!.returnTo, '/');
  assert.equal(data.size, 0);
});

test('sign-in tokens: good one accepted, altered, expired or foreign ones refused', async () => {
  const keys = await testKeys();
  const now = 1_800_000_000;
  const ok = await makeToken(keys, now, { sub: 'u1', email: 'a@example.com', email_verified: true });
  assert.equal((await verifyIdToken(ok, 'salonex-test', now, keys.source)).uid, 'u1');
  const [h, , s] = ok.split('.');
  const forged = `${h}.${Buffer.from(JSON.stringify({ sub: 'admin' })).toString('base64url')}.${s}`;
  await assert.rejects(verifyIdToken(forged, 'salonex-test', now, keys.source));
  await assert.rejects(verifyIdToken(ok, 'another-project', now, keys.source));
  await assert.rejects(verifyIdToken(ok, 'salonex-test', now + 4000, keys.source));
});
