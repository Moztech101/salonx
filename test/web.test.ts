// Tests for the screen logic that does not need a browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatPrice, hoursByDay, mediaUrl, minutesToTime, timeAgo } from '../src/web/format';
import { matchRoute, searchPath } from '../src/web/router';

test('addresses map to screens', () => {
  assert.deepEqual(matchRoute('/'), { name: 'home' });
  assert.deepEqual(matchRoute('/search/'), { name: 'search' });
  assert.deepEqual(matchRoute('/b/mama-fatu-kitchen-ab12cd'), { name: 'listing', slug: 'mama-fatu-kitchen-ab12cd' });
  assert.deepEqual(matchRoute('/b/a%20b'), { name: 'listing', slug: 'a b' });
  assert.equal(matchRoute('/b/a/b').name, 'notfound');
  assert.equal(matchRoute('/nothing').name, 'notfound');
});

test('search addresses leave out empty values', () => {
  assert.equal(searchPath({}), '/search');
  assert.equal(searchPath({ q: 'cassava leaf', category: null, area: 'bo' }), '/search?q=cassava+leaf&area=bo');
});

test('times read naturally', () => {
  const now = 1_000_000;
  assert.equal(timeAgo(now - 5, now), 'just now');
  assert.equal(timeAgo(now - 60, now), '1 minute ago');
  assert.equal(timeAgo(now - 3 * 3600, now), '3 hours ago');
  assert.equal(timeAgo(now - 86400, now), '1 day ago');
  assert.equal(timeAgo(now - 20 * 86400, now), '2 weeks ago');
  assert.equal(timeAgo(now + 500, now), 'just now', 'a clock slightly ahead is not an error');
});

test('opening hours are grouped by day, Monday first', () => {
  assert.equal(hoursByDay([]), null);
  const days = hoursByDay([
    { day_of_week: 1, opens_min: 780, closes_min: 1200 }, { day_of_week: 1, opens_min: 480, closes_min: 600 },
    { day_of_week: 0, opens_min: 600, closes_min: 900 },
  ])!;
  assert.deepEqual(days.map((d) => d.name).slice(0, 2), ['Monday', 'Tuesday']);
  assert.deepEqual(days[0]!.ranges, ['08:00 to 10:00', '13:00 to 20:00']);
  assert.deepEqual(days[1]!.ranges, []);
  assert.equal(days[6]!.name, 'Sunday');
  assert.equal(minutesToTime(1440), '24:00');
});

test('prices and photo addresses', () => {
  assert.equal(formatPrice(null, 'SLE'), null);
  assert.equal(formatPrice(5000, 'SLE'), 'SLE 50');
  assert.equal(formatPrice(12550, 'SLE'), 'SLE 125.50');
  assert.equal(mediaUrl('med_1', true), '/media/med_1/thumb');
  assert.equal(mediaUrl('a/b'), '/media/a%2Fb');
});

test('suggest and track routes', () => {
  assert.deepEqual(matchRoute('/suggest'), { name: 'suggest' });
  assert.deepEqual(matchRoute('/admin'), { name: 'admin' });
  assert.deepEqual(matchRoute('/me'), { name: 'me' });
  assert.deepEqual(matchRoute('/track'), { name: 'track', code: null });
  assert.deepEqual(matchRoute('/track/AB12-CD34'), { name: 'track', code: 'AB12-CD34' });
});

import { judge } from '../src/web/quality';

test('photo quality: small, dark and blurry photos are flagged; a good one passes', () => {
  const w = 64, h = 48;
  const noisy = new Uint8ClampedArray(w * h).map((_, i) => ((i * 7919) % 255)); // lots of edges and mid brightness
  const flat = new Uint8ClampedArray(w * h).fill(128);                           // no edges at all
  const dark = new Uint8ClampedArray(w * h).fill(10);
  assert.deepEqual(judge(1600, 1200, noisy, w, h), []);
  assert.ok(judge(400, 300, noisy, w, h).some((i) => i.level === 'block'));
  assert.ok(judge(1600, 1200, flat, w, h).some((i) => i.text.includes('blurry')));
  assert.ok(judge(1600, 1200, dark, w, h).some((i) => i.text.includes('dark')));
  assert.ok(judge(1200, 1600, noisy, w, h).some((i) => i.text.includes('landscape')));
});

test('demo picture ids map to static files; real ids map to storage', () => {
  assert.equal(mediaUrl('demo_img7'), '/demo/7.jpg');
  assert.equal(mediaUrl('demo_img7', true), '/demo/7-thumb.jpg');
  assert.equal(mediaUrl('med_abc'), '/media/med_abc');
});
