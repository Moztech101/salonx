// Moderation. Each decision is one database transaction (batch): all of it happens, or none.
import { z } from 'zod';
import { normalizeName, slugify } from '../../shared/text';
import { newId } from '../lib/crypto';
import { HttpError, json, readBody, requireStaff, type Handler } from '../lib/http';
import { audit, notify, refreshVerification } from '../lib/records';
import { indexBusiness } from '../lib/search';

export const queue: Handler = async (c) => {
  requireStaff(c);
  const db = c.env.DB;
  const [submissions, claims, reports] = await db.batch([
    db.prepare(`SELECT s.*, (SELECT name FROM businesses WHERE id = s.business_id) AS business_name,
      (SELECT json_group_array(media_id) FROM submission_media WHERE submission_id = s.id) AS media
      FROM submissions s WHERE s.status IN ('pending','needs_info') ORDER BY s.created_at LIMIT 50`),
    db.prepare(`SELECT c.*, b.name AS business_name, u.display_name, u.email,
      (SELECT json_group_array(media_id) FROM claim_evidence WHERE claim_id = c.id) AS evidence FROM claims c JOIN businesses b ON b.id = c.business_id
      JOIN users u ON u.id = c.claimant_id WHERE c.status IN ('pending','needs_info') ORDER BY c.created_at LIMIT 50`),
    db.prepare(`SELECT r.*, b.name AS business_name, b.slug AS business_slug, b.listing_status FROM reports r JOIN businesses b ON b.id = r.business_id
      WHERE r.status = 'open' ORDER BY r.created_at LIMIT 50`),
  ]);
  return json({ submissions: submissions!.results, claims: claims!.results, reports: reports!.results });
};

export const decideSubmission: Handler = async (c) => {
  const staff = requireStaff(c);
  const d = await readBody(c.request, z.object({
    decision: z.enum(['approved', 'rejected', 'needs_info', 'duplicate']), note: z.string().trim().max(500).default(''),
  }));
  const db = c.env.DB;
  const s = await db.prepare(`SELECT * FROM submissions WHERE id = ? AND status IN ('pending','needs_info')`).bind(c.params.id).first<any>();
  if (!s) throw new HttpError(409, 'Already decided or not found');
  const p = JSON.parse(s.payload);
  const ops = [];
  let businessId: string | null = s.business_id;

  if (d.decision === 'approved' && s.kind === 'new_listing') {
    // The id comes from the submission, so approving twice fails on the primary key.
    businessId = `biz_${s.id.slice(4)}`;
    const locationId = newId('loc');
    const slug = `${slugify(p.name)}-${s.id.slice(-6)}`;
    ops.push(db.prepare(`INSERT INTO businesses (id, slug, name, name_normalized, category_id, description, submitted_by, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?)`).bind(businessId, slug, p.name, normalizeName(p.name), p.categoryId, p.description ?? '', s.submitter_user_id, c.now, c.now),
      db.prepare(`INSERT INTO business_locations (id, business_id, is_primary, area_id, landmark, lat, lng) VALUES (?,?,1,?,?,?,?)`)
        .bind(locationId, businessId, p.areaId, p.landmark ?? null, p.lat ?? null, p.lng ?? null));
    for (const kind of ['phone', 'whatsapp']) if (p[kind]) ops.push(db.prepare(
      'INSERT INTO business_contacts (id, business_id, kind, value, value_normalized) VALUES (?,?,?,?,?)').bind(newId('con'), businessId, kind, p[kind], p[kind]));
    ops.push(db.prepare(`INSERT INTO business_media (business_id, media_id, sort_order, is_cover)
        SELECT ?, media_id, row_number() OVER (ORDER BY media_id), row_number() OVER (ORDER BY media_id) = 1
        FROM submission_media WHERE submission_id = ?`).bind(businessId, s.id),
      db.prepare(`UPDATE media SET moderation_state = 'approved' WHERE id IN (SELECT media_id FROM submission_media WHERE submission_id = ?)`).bind(s.id));
  }
  if (d.decision === 'approved' && s.kind === 'edit_suggestion') {
    ops.push(db.prepare('UPDATE businesses SET description = coalesce(?, description), updated_at = ? WHERE id = ?').bind(p.description ?? null, c.now, businessId));
    if (p.landmark) ops.push(db.prepare('UPDATE business_locations SET landmark = ? WHERE business_id = ? AND is_primary = 1').bind(p.landmark, businessId));
    for (const kind of ['phone', 'whatsapp']) if (p[kind]) ops.push(
      db.prepare('DELETE FROM business_contacts WHERE business_id = ? AND kind = ?').bind(businessId, kind),
      db.prepare('INSERT INTO business_contacts (id, business_id, kind, value, value_normalized) VALUES (?,?,?,?,?)').bind(newId('con'), businessId, kind, p[kind], p[kind]));
  }
  if (d.decision === 'rejected' || d.decision === 'duplicate') ops.push(
    db.prepare(`UPDATE media SET moderation_state = 'rejected', moderated_at = ? WHERE id IN (SELECT media_id FROM submission_media WHERE submission_id = ?)`).bind(c.now, s.id));

  ops.push(db.prepare('UPDATE submissions SET status = ?, review_note = ?, reviewed_by = ?, decided_at = ?, business_id = ? WHERE id = ?')
      .bind(d.decision, d.note, staff.id, d.decision === 'needs_info' ? null : c.now, businessId, s.id),
    audit(c.env, staff.id, `submission.${d.decision}`, 'submission', s.id, { businessId }));
  if (s.submitter_user_id) ops.push(notify(c.env, s.submitter_user_id, 'submission_decision', 'submission', s.id,
    `Your suggestion was marked: ${d.decision.replace('_', ' ')}`));
  await db.batch(ops);
  if (d.decision === 'approved' && businessId) await indexBusiness(c.env, businessId);
  return json({ ok: true, businessId });
};

export const decideClaim: Handler = async (c) => {
  const staff = requireStaff(c);
  const d = await readBody(c.request, z.object({
    decision: z.enum(['approved', 'rejected', 'needs_info', 'revoked']),
    method: z.enum(['phone_callback', 'site_visit', 'document', 'other']).optional(),
    note: z.string().trim().max(500).default(''),
  }).refine((v) => v.decision !== 'approved' || v.method, { message: 'Record how you verified the owner', path: ['method'] }));
  const db = c.env.DB;
  const claim = await db.prepare('SELECT * FROM claims WHERE id = ?').bind(c.params.id).first<any>();
  if (!claim) throw new HttpError(404, 'Claim not found');
  const allowed = d.decision === 'revoked' ? ['approved'] : ['pending', 'needs_info'];
  if (!allowed.includes(claim.status)) throw new HttpError(409, 'This claim cannot be changed that way');
  if (claim.claimant_id === staff.id) throw new HttpError(403, 'Another moderator must review your claim');
  const ops = [db.prepare('UPDATE claims SET status = ?, method = coalesce(?, method), review_note = ?, reviewed_by = ?, decided_at = ? WHERE id = ? AND status = ?')
    .bind(d.decision, d.method ?? null, d.note, staff.id, d.decision === 'needs_info' ? null : c.now, claim.id, claim.status)];
  if (d.decision === 'approved') ops.push(db.prepare(
    `INSERT INTO business_members (business_id, user_id, role, claim_id) VALUES (?,?,?,?)
     ON CONFLICT (business_id, user_id) DO UPDATE SET status = 'active', role = excluded.role, claim_id = excluded.claim_id`,
  ).bind(claim.business_id, claim.claimant_id, claim.relationship === 'owner' ? 'owner' : 'manager', claim.id));
  ops.push(refreshVerification(c.env, claim.business_id),
    audit(c.env, staff.id, `claim.${d.decision}`, 'claim', claim.id, { businessId: claim.business_id, method: d.method }),
    notify(c.env, claim.claimant_id, 'claim_decision', 'claim', claim.id, `Your business claim was marked: ${d.decision.replace('_', ' ')}`));
  await db.batch(ops);
  return json({ ok: true });
};

export const decideReport: Handler = async (c) => {
  const staff = requireStaff(c);
  const d = await readBody(c.request, z.object({ status: z.enum(['resolved', 'dismissed']), resolution: z.string().trim().min(3).max(500) }));
  const r = await c.env.DB.prepare(`UPDATE reports SET status = ?, resolution = ?, resolved_by = ?, resolved_at = ? WHERE id = ? AND status = 'open'`)
    .bind(d.status, d.resolution, staff.id, c.now, c.params.id).run();
  if (!r.meta.changes) throw new HttpError(409, 'Already handled or not found');
  await audit(c.env, staff.id, `report.${d.status}`, 'report', c.params.id!).run();
  return json({ ok: true });
};

export const setStatus: Handler = async (c) => {
  const staff = requireStaff(c);
  const d = await readBody(c.request, z.object({
    listingStatus: z.enum(['published', 'hidden', 'suspended']).optional(), disputed: z.boolean().optional(),
    reason: z.string().trim().min(3).max(500),
  }));
  const id = c.params.id!, db = c.env.DB;
  const ops = [db.prepare(`UPDATE businesses SET listing_status = coalesce(?, listing_status), updated_at = ? WHERE id = ? AND listing_status <> 'merged'`)
    .bind(d.listingStatus ?? null, c.now, id)];
  if (d.disputed !== undefined) {
    ops.push(db.prepare('UPDATE businesses SET verification_status = ? WHERE id = ?').bind(d.disputed ? 'disputed' : 'unclaimed', id));
    if (!d.disputed) ops.push(refreshVerification(c.env, id));
  }
  ops.push(audit(c.env, staff.id, 'business.status_changed', 'business', id, d));
  await db.batch(ops);
  await indexBusiness(c.env, id);
  return json({ ok: true });
};

/** Rebuilds search a few listings at a time, to stay inside the per-request query limit. */
export const reindex: Handler = async (c) => {
  requireStaff(c);
  const after = c.url.searchParams.get('after') ?? '';
  const { results } = await c.env.DB.prepare('SELECT id FROM businesses WHERE id > ? ORDER BY id LIMIT 10').bind(after).all<{ id: string }>();
  for (const r of results) await indexBusiness(c.env, r.id);
  return json({ indexed: results.length, next: results.length === 10 ? results[9]!.id : null });
};

/** Takes down (or restores) a single post or photo, for example after a report. */
export const moderateContent: Handler = async (c) => {
  const staff = requireStaff(c);
  const d = await readBody(c.request, z.object({ action: z.enum(['hide', 'restore']), reason: z.string().trim().min(3).max(500) }));
  const hide = d.action === 'hide', id = c.params.id!, type = c.params.type;
  const db = c.env.DB;
  const change = type === 'update'
    ? db.prepare('UPDATE business_updates SET status = ? WHERE id = ? AND published_at IS NOT NULL').bind(hide ? 'hidden' : 'published', id)
    : type === 'media'
      ? db.prepare(`UPDATE media SET moderation_state = ?, moderated_at = ? WHERE id = ? AND visibility = 'public' AND deleted_at IS NULL`).bind(hide ? 'rejected' : 'approved', c.now, id)
      : null;
  if (!change) throw new HttpError(404, 'Not found');
  const r = await change.run();
  if (!r.meta.changes) throw new HttpError(404, 'Not found');
  await audit(c.env, staff.id, `${type}.${d.action}`, type!, id, { reason: d.reason }).run();
  return json({ ok: true });
};
