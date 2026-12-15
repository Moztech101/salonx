// Business dashboard (FR-040 to FR-045). Every handler checks membership on the server.
import { z } from 'zod';
import { newId } from '../lib/crypto';
import { rateLimit } from '../lib/guard';
import { HttpError, json, readBody, requireManager, requireUser, type Handler } from '../lib/http';
import { audit } from '../lib/records';
import { indexBusiness } from '../lib/search';
import { phoneField } from './contribute';

export const myBusinesses: Handler = async (c) => {
  const u = requireUser(c);
  const month = new Date((c.now - 30 * 86400) * 1000).toISOString().slice(0, 10);
  const { results } = await c.env.DB.prepare(
    `SELECT b.id, b.slug, b.name, b.presence_status, b.updated_at,
       (SELECT count(*) FROM follows WHERE business_id = b.id) AS followers,
       (SELECT coalesce(sum(views),0) FROM business_daily_stats WHERE business_id = b.id AND day >= ?1) AS views_30d,
       (SELECT coalesce(sum(calls + whatsapp + directions),0) FROM business_daily_stats WHERE business_id = b.id AND day >= ?1) AS actions_30d
     FROM business_members m JOIN businesses b ON b.id = m.business_id
     WHERE m.user_id = ?2 AND m.status = 'active'`,
  ).bind(month, u.id).all();
  return json({ businesses: results });
};

// Name and category are not here: changing them goes through moderator review.
const editBody = z.object({
  description: z.string().trim().max(2000).optional(),
  landmark: z.string().trim().min(1).max(200).optional(),
  phone: phoneField.optional(), whatsapp: phoneField.optional(),
  hours: z.array(z.object({ day: z.number().int().min(0).max(6), opens: z.number().int().min(0).max(1439), closes: z.number().int().min(1).max(1440) })
    .refine((h) => h.closes > h.opens, 'Closing time must be after opening time')).max(21).optional(),
});
export const edit: Handler = async (c) => {
  const id = c.params.id!;
  const u = await requireManager(c, id);
  const p = await readBody(c.request, editBody);
  const db = c.env.DB;
  const ops = [db.prepare('UPDATE businesses SET description = coalesce(?, description), updated_at = ? WHERE id = ?').bind(p.description ?? null, c.now, id)];
  if (p.landmark) ops.push(db.prepare('UPDATE business_locations SET landmark = ?, updated_at = ? WHERE business_id = ? AND is_primary = 1').bind(p.landmark, c.now, id));
  for (const kind of ['phone', 'whatsapp'] as const) {
    const v = p[kind];
    if (v) ops.push(db.prepare('DELETE FROM business_contacts WHERE business_id = ? AND kind = ?').bind(id, kind),
      db.prepare('INSERT INTO business_contacts (id, business_id, kind, value, value_normalized) VALUES (?,?,?,?,?)').bind(newId('con'), id, kind, v, v));
  }
  if (p.hours) {
    ops.push(db.prepare('DELETE FROM opening_hours WHERE location_id IN (SELECT id FROM business_locations WHERE business_id = ? AND is_primary = 1)').bind(id),
      ...p.hours.map((h) => db.prepare(`INSERT INTO opening_hours (location_id, day_of_week, opens_min, closes_min)
        SELECT id, ?, ?, ? FROM business_locations WHERE business_id = ? AND is_primary = 1`).bind(h.day, h.opens, h.closes, id)));
  }
  ops.push(audit(c.env, u.id, 'business.edited', 'business', id, { fields: Object.keys(p) }));
  await db.batch(ops);
  await indexBusiness(c.env, id);
  return json({ ok: true });
};

export const presence: Handler = async (c) => {
  const id = c.params.id!;
  await requireManager(c, id);
  const { status } = await readBody(c.request, z.object({ status: z.enum(['open', 'closed', 'by_appointment', 'unknown']) }));
  await c.env.DB.prepare('UPDATE businesses SET presence_status = ?, presence_set_at = ? WHERE id = ?').bind(status, c.now, id).run();
  return json({ ok: true });
};

/** Owners edit their own listing's photos; moderators can edit any listing's (so they can fill in imported ones). */
async function photoEditor(c: Parameters<Handler>[0], businessId: string) {
  const u = requireUser(c);
  if (u.role === 'moderator' || u.role === 'admin') {
    if (!(await c.env.DB.prepare(`SELECT 1 FROM businesses WHERE id = ? AND listing_status IN ('published','hidden')`).bind(businessId).first())) {
      throw new HttpError(404, 'Listing not found');
    }
    return u;
  }
  return requireManager(c, businessId);
}
const MAX_LISTING_PHOTOS = 24;

export const listPhotos: Handler = async (c) => {
  const id = c.params.id!;
  await photoEditor(c, id);
  const r = await c.env.DB.prepare(
    `SELECT bm.media_id AS id, bm.is_cover AS isCover, m.moderation_state AS state FROM business_media bm JOIN media m ON m.id = bm.media_id
     WHERE bm.business_id = ? AND m.deleted_at IS NULL ORDER BY bm.is_cover DESC, bm.sort_order, bm.media_id`).bind(id).all();
  return json({ photos: r.results });
};

export const addPhoto: Handler = async (c) => {
  const id = c.params.id!;
  const u = await photoEditor(c, id);
  const { mediaId } = await readBody(c.request, z.object({ mediaId: z.string().max(60) }));
  const db = c.env.DB;
  if (!(await db.prepare(`SELECT 1 FROM media WHERE id = ? AND owner_user_id = ? AND purpose = 'listing' AND moderation_state <> 'rejected' AND deleted_at IS NULL`).bind(mediaId, u.id).first())) {
    throw new HttpError(422, 'Upload the photo first');
  }
  const have = await db.prepare(`SELECT COUNT(*) AS n FROM business_media bm JOIN media m ON m.id = bm.media_id WHERE bm.business_id = ? AND m.deleted_at IS NULL`).bind(id).first<{ n: number }>();
  if ((have?.n ?? 0) >= MAX_LISTING_PHOTOS) throw new HttpError(422, `A listing can have up to ${MAX_LISTING_PHOTOS} photos. Remove one first.`);
  await db.batch([
    db.prepare(`UPDATE media SET moderation_state = 'approved' WHERE id = ?`).bind(mediaId),
    // New photos go to the end; the first photo a listing ever gets becomes its cover.
    db.prepare(`INSERT OR IGNORE INTO business_media (business_id, media_id, sort_order, is_cover)
      SELECT ?1, ?2, COALESCE((SELECT MAX(sort_order) + 1 FROM business_media WHERE business_id = ?1), 0),
             NOT EXISTS (SELECT 1 FROM business_media bm JOIN media m ON m.id = bm.media_id WHERE bm.business_id = ?1 AND bm.is_cover = 1 AND m.deleted_at IS NULL)`).bind(id, mediaId),
    db.prepare('UPDATE businesses SET updated_at = ? WHERE id = ?').bind(c.now, id),
    audit(c.env, u.id, 'business.photo_added', 'business', id, { mediaId }),
  ]);
  return json({ ok: true }, 201);
};

async function attached(c: Parameters<Handler>[0], businessId: string, mediaId: string) {
  if (!(await c.env.DB.prepare('SELECT 1 FROM business_media WHERE business_id = ? AND media_id = ?').bind(businessId, mediaId).first())) {
    throw new HttpError(404, 'That photo is not on this listing');
  }
}

export const setCover: Handler = async (c) => {
  const id = c.params.id!, mediaId = c.params.mediaId!;
  const u = await photoEditor(c, id);
  await attached(c, id, mediaId);
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE business_media SET is_cover = 0 WHERE business_id = ?').bind(id),
    c.env.DB.prepare('UPDATE business_media SET is_cover = 1 WHERE business_id = ? AND media_id = ?').bind(id, mediaId),
    c.env.DB.prepare('UPDATE businesses SET updated_at = ? WHERE id = ?').bind(c.now, id),
    audit(c.env, u.id, 'business.photo_cover', 'business', id, { mediaId }),
  ]);
  return json({ ok: true });
};

export const orderPhotos: Handler = async (c) => {
  const id = c.params.id!;
  const u = await photoEditor(c, id);
  const { order } = await readBody(c.request, z.object({ order: z.array(z.string().max(60)).min(1).max(MAX_LISTING_PHOTOS) }));
  await c.env.DB.batch([
    ...order.map((mediaId, i) => c.env.DB.prepare('UPDATE business_media SET sort_order = ? WHERE business_id = ? AND media_id = ?').bind(i, id, mediaId)),
    audit(c.env, u.id, 'business.photo_order', 'business', id, { count: order.length }),
  ]);
  return json({ ok: true });
};

export const removePhoto: Handler = async (c) => {
  const id = c.params.id!, mediaId = c.params.mediaId!;
  const u = await photoEditor(c, id);
  await attached(c, id, mediaId);
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM business_media WHERE business_id = ? AND media_id = ?').bind(id, mediaId),
    c.env.DB.prepare(`UPDATE media SET deleted_at = ? WHERE id = ? AND purpose = 'listing'`).bind(c.now, mediaId),
    // If the cover went, the next photo in order takes its place.
    c.env.DB.prepare(`UPDATE business_media SET is_cover = 1 WHERE business_id = ?1
      AND media_id = (SELECT bm.media_id FROM business_media bm JOIN media m ON m.id = bm.media_id
                      WHERE bm.business_id = ?1 AND m.deleted_at IS NULL ORDER BY bm.sort_order, bm.media_id LIMIT 1)
      AND NOT EXISTS (SELECT 1 FROM business_media WHERE business_id = ?1 AND is_cover = 1)`).bind(id),
    c.env.DB.prepare('UPDATE businesses SET updated_at = ? WHERE id = ?').bind(c.now, id),
    audit(c.env, u.id, 'business.photo_removed', 'business', id, { mediaId }),
  ]);
  return json({ ok: true });
};

export const postUpdate: Handler = async (c) => {
  const id = c.params.id!;
  const u = await requireManager(c, id);
  const p = await readBody(c.request, z.object({ body: z.string().trim().min(1).max(280), mediaId: z.string().max(60).optional() }));
  await rateLimit(c, `update:${id}`, 10, 24 * 3600);
  const db = c.env.DB;
  const updateId = newId('upd');
  const ops = [];
  if (p.mediaId) {
    if (!(await db.prepare(`SELECT 1 FROM media WHERE id = ? AND owner_user_id = ? AND purpose = 'update' AND moderation_state <> 'rejected'`).bind(p.mediaId, u.id).first())) {
      throw new HttpError(422, 'Upload the photo first');
    }
    ops.push(db.prepare(`UPDATE media SET moderation_state = 'approved' WHERE id = ?`).bind(p.mediaId));
  }
  // Verified managers publish at once; reports and moderators can take a post down afterwards.
  ops.push(db.prepare(`INSERT INTO business_updates (id, business_id, author_id, body, media_id, status, published_at, created_at)
      VALUES (?,?,?,?,?,'published',?,?)`).bind(updateId, id, u.id, p.body, p.mediaId ?? null, c.now, c.now),
    db.prepare('UPDATE businesses SET updated_at = ? WHERE id = ?').bind(c.now, id),
    audit(c.env, u.id, 'update.published', 'update', updateId, { businessId: id }));
  await db.batch(ops);
  return json({ id: updateId }, 201);
};
