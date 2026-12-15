// Everything a visitor can do without an account (FR-002).
import { z } from 'zod';
import { directionsUrl } from '../../shared/geo';
import { openState, type HoursRow, type Presence } from '../../shared/hours';
import { telLink, whatsappLink } from '../../shared/phone';
import { normalizeName } from '../../shared/text';
import { HttpError, json, readBody, type Handler } from '../lib/http';
import { rateLimit } from '../lib/guard';
import { searchIds } from '../lib/search';

const CARD = `SELECT b.id, b.slug, b.name, b.category_id, b.verification_status, b.updated_at,
  a.name AS area, l.landmark,
  (SELECT media_id FROM business_media bm JOIN media m ON m.id = bm.media_id
    WHERE bm.business_id = b.id AND m.moderation_state = 'approved' AND m.deleted_at IS NULL
    ORDER BY bm.is_cover DESC, bm.sort_order LIMIT 1) AS cover_media_id
  FROM businesses b
  LEFT JOIN business_locations l ON l.business_id = b.id AND l.is_primary = 1
  LEFT JOIN areas a ON a.id = l.area_id`;

const PUBLIC_UPDATES = `SELECT u.id, u.body, u.media_id, u.published_at, b.name AS business_name, b.slug
  FROM business_updates u JOIN businesses b ON b.id = u.business_id
  WHERE u.status = 'published' AND b.listing_status = 'published' AND (u.expires_at IS NULL OR u.expires_at > ?)`;

export const home: Handler = async ({ env, now }) => {
  const [categories, recent, updates, banners] = await env.DB.batch([
    env.DB.prepare('SELECT id, name FROM categories WHERE parent_id IS NULL AND is_active = 1 ORDER BY sort_order'),
    env.DB.prepare(`${CARD} WHERE b.listing_status = 'published' ORDER BY b.updated_at DESC, b.id LIMIT 12`),
    env.DB.prepare(`${PUBLIC_UPDATES} ORDER BY u.published_at DESC LIMIT 8`).bind(now),
    env.DB.prepare(`SELECT id, media_id AS mediaId, image_url AS imageUrl, headline, subline, link, credit, credit_url AS creditUrl
      FROM home_banners WHERE is_active = 1 ORDER BY sort_order, created_at LIMIT 12`),
  ]);
  return json({ categories: categories!.results, recent: recent!.results, updates: updates!.results, banners: banners!.results },
    200, { 'cache-control': 'public, max-age=60' });
};

export const reference: Handler = async ({ env }) => {
  const [categories, areas] = await env.DB.batch([
    env.DB.prepare('SELECT id, parent_id, name FROM categories WHERE is_active = 1 ORDER BY sort_order, name'),
    env.DB.prepare('SELECT id, parent_id, kind, name FROM areas ORDER BY name'),
  ]);
  return json({ categories: categories!.results, areas: areas!.results }, 200, { 'cache-control': 'public, max-age=3600' });
};

/** FR-003. "Keyset" paging: continue after the last row seen, so page 50 costs the same as page 1. */
export const browse: Handler = async ({ env, url }) => {
  const category = url.searchParams.get('category');
  const area = url.searchParams.get('area');
  const [t, id] = (url.searchParams.get('cursor') ?? '').split('~');
  const where = [`b.listing_status = 'published'`];
  const args: unknown[] = [];
  if (category) { where.push('b.category_id IN (SELECT id FROM categories WHERE id = ? OR parent_id = ?)'); args.push(category, category); }
  if (area) {
    // The chosen area and everything inside it (district > town > neighbourhood).
    where.push(`l.area_id IN (WITH RECURSIVE inside(id) AS (
      SELECT ? UNION ALL SELECT a2.id FROM areas a2 JOIN inside ON a2.parent_id = inside.id) SELECT id FROM inside)`);
    args.push(area);
  }
  if (t && id) { where.push('(b.updated_at < ? OR (b.updated_at = ? AND b.id > ?))'); args.push(Number(t), Number(t), id); }
  const { results } = await env.DB.prepare(`${CARD} WHERE ${where.join(' AND ')} ORDER BY b.updated_at DESC, b.id LIMIT 21`)
    .bind(...args).all<{ id: string; updated_at: number }>();
  const items = results.slice(0, 20);
  const last = items[items.length - 1];
  return json({ items, nextCursor: results.length > 20 && last ? `${last.updated_at}~${last.id}` : null });
};

export const search: Handler = async (c) => {
  const q = (c.url.searchParams.get('q') ?? '').slice(0, 100).trim();
  if (!q) return json({ items: [] });
  const ids = await searchIds(c.env, q, c.url.searchParams.get('category'), c.url.searchParams.get('area'));
  let items: Record<string, unknown>[] = [];
  if (ids.length) {
    const { results } = await c.env.DB.prepare(
      `${CARD} WHERE b.listing_status = 'published' AND b.id IN (${ids.map(() => '?').join(',')})`,
    ).bind(...ids).all();
    items = ids.map((id) => results.find((r) => r.id === id)).filter((r): r is Record<string, unknown> => !!r);
  }
  // Totals only: which searches happen and which find nothing. No user or IP is stored.
  await c.env.DB.prepare(
    `INSERT INTO search_daily_stats (day, query, searches, zero_results) VALUES (?,?,1,?)
     ON CONFLICT (day, query) DO UPDATE SET searches = searches + 1, zero_results = zero_results + excluded.zero_results`,
  ).bind(new Date(c.now * 1000).toISOString().slice(0, 10), normalizeName(q).slice(0, 60), items.length ? 0 : 1).run();
  return json({ items });
};

/** FR-010 to FR-014. Several questions go to the database in one round trip. */
export const listing: Handler = async ({ env, params, now }) => {
  const b = await env.DB.prepare(
    `SELECT b.id, b.slug, b.name, b.description, b.category_id, c.name AS category, b.listing_status,
            b.verification_status, b.presence_status, b.presence_set_at, b.attributes, b.updated_at, m.slug AS merged_slug
     FROM businesses b JOIN categories c ON c.id = b.category_id LEFT JOIN businesses m ON m.id = b.merged_into_id
     WHERE b.slug = ?`,
  ).bind(params.slug).first<any>();
  if (b?.listing_status === 'merged') return json({ movedTo: b.merged_slug }, 301, { location: `/api/businesses/${b.merged_slug}` });
  if (!b || b.listing_status !== 'published') throw new HttpError(404, 'Listing not found');

  const q = (sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(...a);
  const [locations, contacts, hours, photos, items, updates] = await env.DB.batch([
    q(`SELECT l.id, l.branch_label, l.is_primary, a.name AS area, l.address_text, l.landmark, l.lat, l.lng
       FROM business_locations l JOIN areas a ON a.id = l.area_id WHERE l.business_id = ? ORDER BY l.is_primary DESC`, b.id),
    q(`SELECT kind, value, value_normalized FROM business_contacts WHERE business_id = ? AND is_public = 1`, b.id),
    q(`SELECT h.location_id, h.day_of_week, h.opens_min, h.closes_min FROM opening_hours h
       JOIN business_locations l ON l.id = h.location_id WHERE l.business_id = ?`, b.id),
    q(`SELECT m.id FROM business_media bm JOIN media m ON m.id = bm.media_id WHERE bm.business_id = ?
       AND m.moderation_state = 'approved' AND m.deleted_at IS NULL ORDER BY bm.is_cover DESC, bm.sort_order LIMIT 12`, b.id),
    q(`SELECT kind, name, description, price_minor, currency, is_available FROM business_items
       WHERE business_id = ? ORDER BY kind, sort_order LIMIT 100`, b.id),
    q(`${PUBLIC_UPDATES} AND u.business_id = ? ORDER BY u.published_at DESC LIMIT 10`, now, b.id),
  ]);
  const primary = locations!.results[0] as any;
  const allHours = hours!.results as unknown as (HoursRow & { location_id: string })[];
  const { listing_status, merged_slug, presence_status, presence_set_at, attributes, ...pub } = b;
  return json({
    ...pub,
    attributes: JSON.parse(attributes),
    open: openState(allHours.filter((h) => h.location_id === primary?.id), presence_status as Presence, presence_set_at, now),
    locations: locations!.results.map((l: any) => ({ ...l, directionsUrl: l.lat === null ? null : directionsUrl(l) })),
    contacts: contacts!.results.map((x: any) => ({
      kind: x.kind, value: x.value,
      href: x.kind === 'phone' ? telLink(x.value_normalized)
        : x.kind === 'whatsapp' ? whatsappLink(x.value_normalized)
        : ['website', 'facebook', 'instagram'].includes(x.kind) && /^https?:\/\/[^\s'"<>]+$/i.test(x.value) ? x.value : null, // only plain web addresses become links
    })),
    hours: allHours, photos: photos!.results.map((p) => p.id), items: items!.results, updates: updates!.results,
  });
};

const eventBody = z.object({ businessId: z.string().max(60), type: z.enum(['view', 'call', 'whatsapp', 'directions']) });
export const event: Handler = async (c) => {
  const { businessId, type } = await readBody(c.request, eventBody);
  await rateLimit(c, 'event', 200, 3600);
  const column = { view: 'views', call: 'calls', whatsapp: 'whatsapp', directions: 'directions' }[type]; // fixed list
  await c.env.DB.prepare(
    `INSERT INTO business_daily_stats (business_id, day, ${column})
     SELECT id, ?, 1 FROM businesses WHERE id = ? AND listing_status = 'published'
     ON CONFLICT (business_id, day) DO UPDATE SET ${column} = ${column} + 1`,
  ).bind(new Date(c.now * 1000).toISOString().slice(0, 10), businessId).run();
  return json({ ok: true });
};

/** Settings the browser needs. Only public values are listed here; secrets never appear. */
export const config: Handler = async ({ env }) => {
  const clean = (v: string | undefined) => (v && !v.startsWith('your-') ? v : null);
  const projectId = clean(env.FIREBASE_PROJECT_ID), apiKey = clean(env.FIREBASE_API_KEY);
  return json({
    firebase: projectId && apiKey ? { apiKey, authDomain: clean(env.FIREBASE_AUTH_DOMAIN) ?? `${projectId}.firebaseapp.com`, projectId } : null,
    turnstileSiteKey: clean(env.TURNSTILE_SITE_KEY),
    satelliteKey: clean(env.SATELLITE_API_KEY),
  }, 200, { 'cache-control': 'public, max-age=300' });
};
