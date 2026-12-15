// Home page banners. Public read happens in public.ts (home); this file is the moderator editor.
import { z } from 'zod';
import { newId } from '../lib/crypto';
import { HttpError, json, readBody, requireStaff, type Handler } from '../lib/http';
import { audit } from '../lib/records';

const WIKI = /^https:\/\/upload\.wikimedia\.org\/[A-Za-z0-9_\-./%()~,]+$/;
const SAFE_LINK = /^(\/(?!\/)[A-Za-z0-9_\-./?=&%~]*|https:\/\/[A-Za-z0-9.-]+(\/[^\s"'<>]*)?)$/;
const CREDIT_URL = /^https:\/\/commons\.wikimedia\.org\/[^\s"'<>]*$/;

const fields = {
  headline: z.string().trim().max(80).default(''),
  subline: z.string().trim().max(160).default(''),
  link: z.string().trim().max(300).regex(SAFE_LINK, 'Use a page on this site (starting with /) or an https address').nullable().default(null),
  credit: z.string().trim().max(200).default(''),
  creditUrl: z.string().trim().max(400).regex(CREDIT_URL, 'Credit links must point to commons.wikimedia.org').nullable().default(null),
  isActive: z.boolean().default(true),
};
const create = z.object({
  ...fields,
  mediaId: z.string().max(60).nullable().default(null),
  imageUrl: z.string().trim().max(500).regex(WIKI, 'Only upload.wikimedia.org pictures can be linked').nullable().default(null),
}).refine((v) => !!v.mediaId !== !!v.imageUrl, 'Give either an uploaded photo or a Wikimedia picture address');

export const list: Handler = async (c) => {
  requireStaff(c);
  const r = await c.env.DB.prepare(
    `SELECT id, media_id AS mediaId, image_url AS imageUrl, headline, subline, link, credit, credit_url AS creditUrl,
            sort_order AS sortOrder, is_active AS isActive FROM home_banners ORDER BY sort_order, created_at`).all();
  return json({ banners: r.results });
};

export const add: Handler = async (c) => {
  const staff = requireStaff(c);
  const b = await readBody(c.request, create);
  if (b.mediaId) {
    const m = await c.env.DB.prepare(`SELECT 1 FROM media WHERE id = ? AND owner_user_id = ? AND purpose = 'update' AND visibility = 'public'
      AND moderation_state <> 'rejected' AND deleted_at IS NULL`).bind(b.mediaId, staff.id).first();
    if (!m) throw new HttpError(400, 'That photo was not found. Upload it again.');
  }
  const count = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM home_banners').first<{ n: number }>();
  if ((count?.n ?? 0) >= 12) throw new HttpError(400, 'Twelve banners is the limit. Remove one first.');
  const id = newId('ban');
  await c.env.DB.batch([
    // A moderator placing a picture is the approval, so visitors can load it.
    ...(b.mediaId ? [c.env.DB.prepare(`UPDATE media SET moderation_state = 'approved' WHERE id = ?`).bind(b.mediaId)] : []),
    c.env.DB.prepare(`INSERT INTO home_banners (id, media_id, image_url, headline, subline, link, credit, credit_url, sort_order, is_active, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, COALESCE((SELECT MAX(sort_order) + 1 FROM home_banners), 0), ?, ?, ?)`)
      .bind(id, b.mediaId, b.imageUrl, b.headline, b.subline, b.link, b.credit, b.creditUrl, b.isActive ? 1 : 0, staff.id, c.now),
    audit(c.env, staff.id, 'banner.add', 'banner', id),
  ]);
  return json({ id }, 201);
};

export const edit: Handler = async (c) => {
  const staff = requireStaff(c);
  const b = await readBody(c.request, z.object({
    headline: fields.headline.optional(), subline: fields.subline.optional(), link: fields.link.optional(),
    credit: fields.credit.optional(), creditUrl: fields.creditUrl.optional(), isActive: z.boolean().optional(),
    move: z.enum(['up', 'down']).optional(),
  }));
  const id = c.params.id!;
  const row = await c.env.DB.prepare('SELECT sort_order FROM home_banners WHERE id = ?').bind(id).first<{ sort_order: number }>();
  if (!row) throw new HttpError(404, 'Banner not found');
  const set: string[] = []; const args: unknown[] = [];
  const map: Record<string, string> = { headline: 'headline', subline: 'subline', link: 'link', credit: 'credit', creditUrl: 'credit_url' };
  for (const [k, col] of Object.entries(map)) { const v = (b as any)[k]; if (v !== undefined) { set.push(`${col} = ?`); args.push(v); } }
  if (b.isActive !== undefined) { set.push('is_active = ?'); args.push(b.isActive ? 1 : 0); }
  const stmts = [];
  if (set.length) stmts.push(c.env.DB.prepare(`UPDATE home_banners SET ${set.join(', ')} WHERE id = ?`).bind(...args, id));
  if (b.move) {
    // Swap with the neighbour in that direction, so order is always explicit and never ties.
    const n = await c.env.DB.prepare(
      b.move === 'up'
        ? 'SELECT id, sort_order FROM home_banners WHERE sort_order < ? ORDER BY sort_order DESC LIMIT 1'
        : 'SELECT id, sort_order FROM home_banners WHERE sort_order > ? ORDER BY sort_order LIMIT 1').bind(row.sort_order).first<{ id: string; sort_order: number }>();
    if (n) stmts.push(
      c.env.DB.prepare('UPDATE home_banners SET sort_order = ? WHERE id = ?').bind(n.sort_order, id),
      c.env.DB.prepare('UPDATE home_banners SET sort_order = ? WHERE id = ?').bind(row.sort_order, n.id));
  }
  if (stmts.length) await c.env.DB.batch([...stmts, audit(c.env, staff.id, 'banner.edit', 'banner', id)]);
  return json({ ok: true });
};

export const remove: Handler = async (c) => {
  const staff = requireStaff(c);
  const id = c.params.id!;
  await c.env.DB.batch([c.env.DB.prepare('DELETE FROM home_banners WHERE id = ?').bind(id), audit(c.env, staff.id, 'banner.remove', 'banner', id)]);
  return json({ ok: true });
};
