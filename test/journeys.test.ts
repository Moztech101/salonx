// The PRD's five user journeys (section 6), run through the real Worker code.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import worker from '../src/worker/index';
import { testEnv } from './d1-shim';
import { makeToken, testKeys } from './tokens';

const ORIGIN = 'https://salonex.test';
const t = testEnv();
let keys: Awaited<ReturnType<typeof testKeys>>;
let maxQueries = 0;

before(async () => {
  keys = await testKeys();
  globalThis.fetch = (async (input: any) => String(input).includes('turnstile')
    ? Response.json({ success: true }) : Response.json({ keys: [keys.jwk] })) as typeof fetch;
});

async function call(method: string, path: string, opts: { body?: unknown; cookie?: string; raw?: Uint8Array<ArrayBuffer>; headers?: Record<string, string> } = {}) {
  const start = t.DB.queries + t.SEARCH_DB.queries;
  const res = await worker.fetch(new Request(ORIGIN + path, {
    method, headers: { origin: ORIGIN, ...(opts.cookie ? { cookie: opts.cookie } : {}), ...opts.headers },
    body: opts.raw ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
  }), t.env);
  maxQueries = Math.max(maxQueries, t.DB.queries + t.SEARCH_DB.queries - start);
  const type = res.headers.get('content-type') ?? '';
  return { status: res.status, headers: res.headers, data: type.includes('json') ? await res.json() as any : await res.text() };
}
async function signIn(uid: string, role?: 'moderator') {
  const idToken = await makeToken(keys, Math.floor(Date.now() / 1000), { sub: uid, email: `${uid}@example.com`, email_verified: true, name: uid });
  const r = await call('POST', '/api/auth/session', { body: { idToken } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  if (role) t.DB.raw.prepare('UPDATE users SET role = ? WHERE firebase_uid = ?').run(role, uid);
  return r.headers.get('set-cookie')!.split(';')[0]!;
}

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xda, 0, 2]);
const listing = {
  name: 'Mama Fatu Kitchen', categoryId: 'food-dining', areaId: 'town-freetown', phone: '076 123456',
  landmark: 'Behind the blue filling station', lat: 8.4841, lng: -13.2341, description: 'Cassava leaf and jollof rice.',
};
let mod: string, owner: string, fan: string, businessId: string, slug: string, photoId: string, uploadToken: string;

test('Journey C: a visitor suggests a business; it waits for review', async () => {
  assert.deepEqual((await call('POST', '/api/duplicates', { body: { name: listing.name } })).data.matches, []);
  const up = await call('POST', '/api/media', { raw: jpeg, headers: { 'x-turnstile-token': 'ok' } });
  assert.equal(up.status, 201, JSON.stringify(up.data));
  photoId = up.data.mediaId;
  const spare = await call('POST', '/api/media', { raw: jpeg, headers: { 'x-turnstile-token': 'ok' } });
  const thumb = (id: string, token: string) => call('PUT', `/api/media/${id}/thumb`, { raw: jpeg, headers: { 'x-upload-token': token } });
  assert.equal((await thumb(spare.data.mediaId, spare.data.uploadToken)).status, 201);
  uploadToken = up.data.uploadToken;
  assert.equal((await call('GET', `/media/${photoId}`)).status, 404, 'unreviewed photo is private');
  assert.equal((await call('POST', '/api/submissions', { body: listing })).status, 403, 'needs human check');
  assert.equal((await call('POST', '/api/submissions', { body: { name: 'X' } })).status, 422);
  const sub = await call('POST', '/api/submissions', { body: { ...listing, turnstileToken: 'ok', photos: [{ mediaId: photoId, uploadToken: up.data.uploadToken }] } });
  assert.equal(sub.status, 201, JSON.stringify(sub.data));
  assert.equal((await call('GET', `/api/submissions/${sub.data.trackingCode}`)).data.status, 'pending');
  assert.equal((await call('GET', '/api/search?q=fatu')).data.items.length, 0, 'not public yet');
  const again = await call('POST', '/api/duplicates', { body: { name: 'Mama Fatu Kitchen', phone: '+23276123456' } });
  assert.equal(again.data.matches[0].source, 'pending');
  assert.equal(again.data.matches[0].name, undefined, 'pending details stay private');

  mod = await signIn('moderator1', 'moderator');
  const queue = await call('GET', '/api/admin/queue', { cookie: mod });
  const id = queue.data.submissions[0].id;
  const ok = await call('POST', `/api/admin/submissions/${id}`, { cookie: mod, body: { decision: 'approved' } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  businessId = ok.data.businessId;
  assert.equal((await call('POST', `/api/admin/submissions/${id}`, { cookie: mod, body: { decision: 'approved' } })).status, 409);
  assert.equal((await thumb(photoId, uploadToken)).status, 409, 'no new images after review');
  assert.equal((t.DB.raw.prepare('SELECT count(*) n FROM business_members').get() as any).n, 0, 'contributor gets no ownership');
});

test('Journey A: browse, search, open a listing and get directions without an account', async () => {
  assert.equal((await call('GET', '/api/home')).data.categories.length, 4, 'four launch categories are shown');
  for (const q of ['fatu', 'cassava', 'filling station', 'freetown', 'food', 'mama fat']) {
    assert.equal((await call('GET', `/api/search?q=${encodeURIComponent(q)}`)).data.items.length, 1, q);
  }
  assert.equal((await call('GET', '/api/search?q=fatu&area=western-area-urban')).data.items.length, 1);
  assert.equal((await call('GET', '/api/search?q=fatu&area=bo')).data.items.length, 0);
  const browse = await call('GET', '/api/businesses?category=food-dining&area=western-area');
  assert.equal(browse.data.items.length, 1);
  slug = browse.data.items[0].slug;
  const page = (await call('GET', `/api/businesses/${slug}`)).data;
  assert.equal(page.verification_status, 'unclaimed');
  assert.equal(page.contacts[0].href, 'tel:+23276123456');
  assert.match(page.locations[0].directionsUrl, /destination=8.4841,-13.2341/);
  assert.deepEqual(page.photos, [photoId]);
  assert.equal((await call('PUT', `/api/media/${photoId}/thumb`, { cookie: mod, raw: jpeg })).status, 403, 'only the uploader');
  assert.equal((await call('GET', `/media/${photoId}`)).status, 200);
  assert.match((await call('GET', `/b/${slug}`)).data, /og:title" content="Mama Fatu Kitchen \| SaloneX"/);
  assert.equal((await call('POST', '/api/events', { body: { businessId, type: 'call' } })).status, 200);
});

test('Journey B: follow needs an account, then works and can repeat safely', async () => {
  assert.equal((await call('PUT', `/api/me/follows/${businessId}`)).status, 401);
  fan = await signIn('fan1');
  for (let i = 0; i < 2; i++) assert.equal((await call('PUT', `/api/me/follows/${businessId}`, { cookie: fan })).status, 200);
  await call('PUT', `/api/me/saved/${businessId}`, { cookie: fan });
  const lib = (await call('GET', '/api/me/library', { cookie: fan })).data;
  assert.equal(lib.follows.length, 1);
  assert.equal(lib.saved.length, 1);
  await call('PATCH', '/api/me', { cookie: fan, body: { interests: ['food-dining'], followedUpdates: true, bio: 'Food lover' } });
  const profile = (await call('GET', '/api/me', { cookie: fan })).data.user;
  assert.deepEqual([profile.interests, profile.followed_updates, profile.bio], [['food-dining'], 1, 'Food lover']);
});

test('Journey D: only an approved claim grants management', async () => {
  owner = await signIn('owner1');
  const edit = () => call('PATCH', `/api/manage/businesses/${businessId}`, { cookie: owner, body: { description: 'Now with fresh ginger juice.', hours: [{ day: 1, opens: 480, closes: 1200 }] } });
  assert.equal((await edit()).status, 403);
  const proof = await call('POST', '/api/media?purpose=claim_evidence', { raw: jpeg, cookie: owner });
  const claim = await call('POST', '/api/claims', { cookie: owner, body: { businessId, relationship: 'owner', contactPhone: '076 123456', evidence: [proof.data.mediaId] } });
  assert.equal(claim.status, 201, JSON.stringify(claim.data));
  assert.equal((await call('GET', `/api/businesses/${slug}`)).data.verification_status, 'claim_pending');
  assert.equal((await call('GET', `/media/${proof.data.mediaId}`, { cookie: fan })).status, 404, 'evidence is private');
  assert.equal((await edit()).status, 403);
  assert.equal((await call('POST', `/api/admin/claims/${claim.data.id}`, { cookie: owner, body: { decision: 'approved', method: 'other' } })).status, 403);
  assert.equal((await call('POST', `/api/admin/claims/${claim.data.id}`, { cookie: mod, body: { decision: 'approved' } })).status, 422);
  const ok = await call('POST', `/api/admin/claims/${claim.data.id}`, { cookie: mod, body: { decision: 'approved', method: 'phone_callback' } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal((await edit()).status, 200);
  assert.equal((await call('GET', `/api/businesses/${slug}`)).data.verification_status, 'verified');
  assert.equal((await call('GET', '/api/search?q=ginger')).data.items.length, 1, 'search re-indexed');
});

test('listing photos: owners and moderators can add, choose the cover, reorder and remove; others cannot', async () => {
  const base = `/api/manage/businesses/${businessId}/photos`;
  const upload = async (cookie: string) => (await call('POST', '/api/media?purpose=listing', { raw: jpeg, cookie })).data.mediaId as string;
  const first = await call('GET', base, { cookie: owner }); assert.equal(first.status, 200, JSON.stringify(first.data));
  const before = first.data.photos.length;
  assert.equal((await call('GET', base, { cookie: fan })).status, 403);
  assert.equal((await call('GET', base)).status, 401);
  const a = await upload(owner), b = await upload(mod);
  assert.equal((await call('POST', base, { body: { mediaId: a }, cookie: owner })).status, 201);
  assert.equal((await call('POST', base, { body: { mediaId: b }, cookie: mod })).status, 201); // a moderator may fill in any listing
  const stray = await upload(fan);
  assert.equal((await call('POST', base, { body: { mediaId: stray }, cookie: fan })).status, 403);
  let list = (await call('GET', base, { cookie: owner })).data.photos;
  assert.equal(list.length, before + 2);
  assert.equal(list.filter((p: any) => p.isCover).length, 1);
  assert.equal(list[list.length - 1].id, b); // new photos go last
  // choose a new cover: still exactly one, and it leads the list
  assert.equal((await call('POST', `${base}/${b}/cover`, { cookie: owner })).status, 200);
  list = (await call('GET', base, { cookie: owner })).data.photos;
  assert.equal(list[0].id, b); assert.equal(list.filter((p: any) => p.isCover).length, 1);
  // a photo of another listing cannot be touched through this one
  assert.equal((await call('POST', `${base}/med_not_here/cover`, { cookie: owner })).status, 404);
  assert.equal((await call('DELETE', `${base}/${a}`, { cookie: fan })).status, 403);
  // reorder, then remove the cover: the next photo takes over
  const ids = list.map((p: any) => p.id).reverse();
  assert.equal((await call('PUT', `${base}/order`, { body: { order: ids }, cookie: owner })).status, 200);
  assert.equal((await call('DELETE', `${base}/${b}`, { cookie: owner })).status, 200);
  list = (await call('GET', base, { cookie: owner })).data.photos;
  assert.equal(list.length, before + 1); assert.equal(list.filter((p: any) => p.isCover).length, 1);
  assert.ok(!list.some((p: any) => p.id === b));
  assert.equal((await call('GET', `/media/${b}/thumb`)).status, 404); // removed means gone for visitors
  // Tidy up so later tests that count stored files are not disturbed by this one.
  for (const id of [a, b, stray]) {
    const m = t.DB.raw.prepare('SELECT storage_key, thumb_key FROM media WHERE id = ?').get(id) as any;
    if (m) { t.files.delete(m.storage_key); if (m.thumb_key) t.files.delete(m.thumb_key); }
    t.DB.raw.prepare('DELETE FROM business_media WHERE media_id = ?').run(id);
    t.DB.raw.prepare('DELETE FROM media WHERE id = ?').run(id);
  }
  t.DB.raw.prepare('UPDATE business_media SET is_cover = 1 WHERE business_id = ? AND media_id = ?').run(businessId, photoId);
});

test('Journey E: an update reaches the profile, home and followers; moderators can remove it', async () => {
  const post = await call('POST', `/api/manage/businesses/${businessId}/updates`, { cookie: owner, body: { body: 'Today: groundnut soup.' } });
  assert.equal(post.status, 201, JSON.stringify(post.data));
  assert.equal((await call('PUT', `/api/manage/businesses/${businessId}/presence`, { cookie: owner, body: { status: 'by_appointment' } })).status, 200);
  const page = (await call('GET', `/api/businesses/${slug}`)).data;
  assert.equal(page.updates.length, 1);
  assert.equal(page.open.state, 'by_appointment');
  assert.equal((await call('GET', '/api/home')).data.updates.length, 1);
  let inbox = (await call('GET', '/api/me/notifications', { cookie: fan })).data;
  assert.equal(inbox.updates.length, 1);
  assert.equal(inbox.updates[0].unread, 1);
  await call('POST', '/api/me/notifications/seen', { cookie: fan });
  inbox = (await call('GET', '/api/me/notifications', { cookie: fan })).data;
  assert.equal(inbox.updates[0].unread, 0);
  assert.equal((await call('GET', '/api/manage/businesses', { cookie: owner })).data.businesses[0].followers, 1);
  await call('POST', `/api/admin/content/update/${post.data.id}`, { cookie: mod, body: { action: 'hide', reason: 'test takedown' } });
  assert.equal((await call('GET', '/api/me/notifications', { cookie: fan })).data.updates.length, 0);
});

test('safety: cross-site posts, reports, suspension, account deletion, clean-up', async () => {
  assert.equal((await call('POST', '/api/reports', { headers: { origin: 'https://evil.example' }, body: {} })).status, 403);
  assert.equal((await call('POST', '/api/reports', { body: { businessId, reason: 'wrong_location', turnstileToken: 'ok' } })).status, 201);
  await call('POST', `/api/admin/businesses/${businessId}/status`, { cookie: mod, body: { listingStatus: 'suspended', reason: 'test' } });
  assert.equal((await call('GET', `/api/businesses/${slug}`)).status, 404);
  assert.equal((await call('GET', '/api/search?q=fatu')).data.items.length, 0);
  await call('POST', `/api/admin/businesses/${businessId}/status`, { cookie: mod, body: { listingStatus: 'published', reason: 'test' } });
  assert.equal((await call('DELETE', '/api/me', { cookie: owner })).status, 200);
  assert.equal((await call('GET', `/api/businesses/${slug}`)).data.verification_status, 'unclaimed');
  assert.equal((await call('GET', '/api/me', { cookie: owner })).data.user, null);
  await call('POST', '/api/media', { raw: jpeg, headers: { 'x-turnstile-token': 'ok' } });
  t.DB.raw.exec(`UPDATE media SET created_at = 0 WHERE moderation_state = 'pending' AND purpose = 'listing'`);
  assert.equal((await call('POST', '/api/submissions', { body: { kind: 'edit_suggestion', businessId, photos: [{ mediaId: 'x' }], turnstileToken: 'ok' } })).status, 422);
  // An old photo taken down today must stay restorable.
  await call('POST', `/api/admin/content/media/${photoId}`, { cookie: mod, body: { action: 'hide', reason: 'test takedown' } });
  t.DB.raw.prepare('UPDATE media SET created_at = 0 WHERE id = ?').run(photoId);
  const gone = () => (t.DB.raw.prepare('SELECT deleted_at FROM media WHERE id = ?').get(photoId) as any).deleted_at;
  const files = t.files.size;
  await worker.scheduled({}, t.env);
  assert.equal(t.files.size, files - 3, 'orphans removed: one photo, plus the spare and its thumbnail');
  assert.equal(gone(), null, 'kept during the appeal window');
  t.DB.raw.prepare('UPDATE media SET moderated_at = 0 WHERE id = ?').run(photoId);
  await worker.scheduled({}, t.env);
  assert.notEqual(gone(), null, 'removed after the appeal window');
});

test('every request stays within the D1 free-plan limit of 50 queries', () => {
  assert.ok(maxQueries <= 50, `highest was ${maxQueries}`);
  console.log(`highest queries in one request: ${maxQueries}`);
});

test('public config exposes only public values and hides placeholders', async () => {
  const r = await call('GET', '/api/config');
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.data).sort(), ['firebase', 'satelliteKey', 'turnstileSiteKey']);
  assert.equal(r.data.firebase, null); // no web API key configured in tests
  const text = JSON.stringify(r.data);
  assert.ok(!text.includes('secret') && !text.includes('salt'));
});

test('demo listings load, can be searched and browsed, and can be removed cleanly', async () => {
  const { readFileSync } = await import('node:fs');
  const run = (db: any, file: string) => db.raw.exec(readFileSync(file, 'utf8'));
  const count = (db: any, sql: string): number => Number((db.raw.prepare(sql).get() as { c: number }).c);
  run(t.DB, 'seed/demo.sql'); run(t.SEARCH_DB, 'seed/demo_search.sql');
  run(t.DB, 'seed/demo_images.sql'); run(t.DB, 'seed/demo_images.sql'); // twice: must be safe to repeat
  assert.equal(count(t.DB, "SELECT count(*) c FROM business_media WHERE business_id LIKE 'biz_demo%' AND is_cover = 1"), 16);
  const covers = await call('GET', '/api/businesses?category=food-dining');
  const demos = covers.data.items.filter((i: any) => i.slug.startsWith('demo-'));
  assert.ok(demos.length > 0 && demos.every((i: any) => String(i.cover_media_id ?? i.photo ?? '').startsWith('demo_img')), 'demo cards have a cover');
  const found = await call('GET', '/api/search?q=bakery');
  assert.ok(found.data.items.some((i: any) => i.name === 'Sweet Mama Bakery (Demo)'));
  const area = await call('GET', '/api/businesses?category=places-getaways&area=town-freetown');
  assert.ok(area.data.items.length >= 2);
  const one = await call('GET', '/api/businesses/demo-sweet-mama-bakery');
  assert.equal(one.status, 200);
  assert.ok(one.data.hours.length > 0 && one.data.items.length > 0 && one.data.locations[0].directionsUrl);
  assert.equal(count(t.DB, "SELECT count(*) c FROM businesses WHERE id LIKE 'biz_demo%'"), 16);
  run(t.DB, 'seed/demo_remove.sql'); run(t.SEARCH_DB, 'seed/demo_remove_search.sql');
  for (const sql of ["SELECT count(*) c FROM businesses WHERE id LIKE 'biz_demo%'", "SELECT count(*) c FROM business_items WHERE business_id LIKE 'biz_demo%'", "SELECT count(*) c FROM opening_hours WHERE location_id LIKE 'loc_demo%'", "SELECT count(*) c FROM media WHERE id LIKE 'demo_img%'"]) {
    assert.equal(count(t.DB, sql), 0, sql);
  }
  assert.equal(count(t.SEARCH_DB, "SELECT count(*) c FROM search_docs WHERE business_id LIKE 'biz_demo%'"), 0);
  assert.equal((await call('GET', '/api/search?q=bakery')).data.items.length, 0);
});

test('security headers are on API responses, and public/_headers matches the code', async () => {
  const res = await worker.fetch(new Request(ORIGIN + '/api/config'), t.env);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.ok(res.headers.get('strict-transport-security'));
  const { ENFORCED, CSP } = await import('../src/worker/lib/headers');
  const { readFileSync } = await import('node:fs');
  const file = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  for (const [k, v] of Object.entries(ENFORCED)) assert.ok(file.includes(`${k}: ${v}`), `_headers is missing ${k}`);
  assert.ok(file.includes(CSP), '_headers CSP differs from the code; regenerate it');
});

test('SQL injection text is treated as plain data', async () => {
  const evil = encodeURIComponent("x' OR 1=1; DROP TABLE businesses;--");
  assert.equal((await call('GET', `/api/search?q=${evil}`)).status, 200);
  assert.equal((await call('GET', `/api/businesses?category=${evil}&area=${evil}&cursor=${evil}`)).status, 200);
  const after = await call('GET', '/api/home');
  assert.equal(after.status, 200); // the businesses table still exists
});

test('home banners: only moderators edit them, bad pictures and links are refused, order is explicit', async () => {
  const wiki = 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Freetown_harbour.jpg';
  const good = { imageUrl: wiki, headline: 'Freetown at dusk', link: '/search?category=food-dining', credit: 'Photo: A. Person, CC BY-SA 4.0', creditUrl: 'https://commons.wikimedia.org/wiki/File:Freetown_harbour.jpg' };
  assert.equal((await call('POST', '/api/admin/banners', { body: good, cookie: fan })).status, 403);
  assert.equal((await call('POST', '/api/admin/banners', { body: good })).status, 401);
  // Anything that could run script or load from an unapproved host is refused.
  assert.equal((await call('POST', '/api/admin/banners', { body: { ...good, imageUrl: 'https://evil.example/x.jpg' }, cookie: mod })).status, 422);
  assert.equal((await call('POST', '/api/admin/banners', { body: { ...good, link: 'javascript:alert(1)' }, cookie: mod })).status, 422);
  assert.equal((await call('POST', '/api/admin/banners', { body: { ...good, link: '//evil.example' }, cookie: mod })).status, 422);
  assert.equal((await call('POST', '/api/admin/banners', { body: { ...good, creditUrl: 'https://evil.example/' }, cookie: mod })).status, 422);
  assert.equal((await call('POST', '/api/admin/banners', { body: { headline: 'no picture' }, cookie: mod })).status, 422);
  const a = await call('POST', '/api/admin/banners', { body: good, cookie: mod });
  const b = await call('POST', '/api/admin/banners', { body: { ...good, headline: 'Lakka beach' }, cookie: mod });
  assert.equal(a.status, 201); assert.equal(b.status, 201);
  let home = (await call('GET', '/api/home')).data.banners;
  assert.deepEqual(home.map((x: any) => x.headline), ['Freetown at dusk', 'Lakka beach']);
  await call('PATCH', `/api/admin/banners/${b.data.id}`, { body: { move: 'up' }, cookie: mod });
  await call('PATCH', `/api/admin/banners/${a.data.id}`, { body: { isActive: false }, cookie: mod });
  home = (await call('GET', '/api/home')).data.banners;
  assert.deepEqual(home.map((x: any) => x.headline), ['Lakka beach']); // hidden ones are not public
  assert.equal((await call('DELETE', `/api/admin/banners/${b.data.id}`, { cookie: mod })).status, 200);
  assert.equal((await call('DELETE', `/api/admin/banners/${b.data.id}`, { cookie: fan })).status, 403);
});

test('a banner made from an uploaded photo is public once placed, and only the uploader can place it', async () => {
  const up = await call('POST', '/api/media?purpose=update', { raw: jpeg, cookie: mod });
  assert.equal(up.status, 201, JSON.stringify(up.data));
  const id = up.data.mediaId as string;
  assert.equal((await call('GET', `/media/${id}`)).status, 404); // not public yet
  assert.equal((await call('POST', '/api/admin/banners', { body: { mediaId: 'med_nope' }, cookie: mod })).status, 400);
  const other = await signIn('moderator2', 'moderator');
  assert.equal((await call('POST', '/api/admin/banners', { body: { mediaId: id }, cookie: other })).status, 400);
  assert.equal((await call('POST', '/api/admin/banners', { body: { mediaId: id, headline: 'Our market' }, cookie: mod })).status, 201);
  assert.equal((await call('GET', `/media/${id}`)).status, 200);
});
