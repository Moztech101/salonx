// Duplicate check, submissions, reports, claims and photo upload.
import { z } from 'zod';
import { rankDuplicates, type Candidate, type DuplicateProbe } from '../../shared/duplicates';
import { boundingBox } from '../../shared/geo';
import { normalizePhone } from '../../shared/phone';
import { normalizeName, toFtsQuery } from '../../shared/text';
import type { Env } from '../env';
import { newId, randomToken, sha256, trackingCode } from '../lib/crypto';
import { rateLimit, requireHuman } from '../lib/guard';
import { HttpError, json, readBody, requireUser, type Ctx, type Handler } from '../lib/http';
import { inspectImage } from '../lib/images';
import { audit, refreshVerification } from '../lib/records';
import { mediaStore } from '../lib/store';

export const phoneField = z.string().max(25).transform((v, ctx) => {
  const n = normalizePhone(v);
  if (!n) { ctx.addIssue({ code: 'custom', message: 'Enter a valid phone number, for example 076 123456' }); return z.NEVER; }
  return n;
});
const point = { lat: z.number().min(6.7).max(10.1).optional(), lng: z.number().min(-13.6).max(-10.2).optional() };

const probeBody = z.object({
  name: z.string().trim().min(2).max(120), categoryId: z.string().max(60).optional(),
  phone: phoneField.optional(), ...point,
});

/** FR-020 and FR-023. Collect a small set of likely rows with indexes, then score them in code. */
export async function findDuplicates(env: Env, input: z.infer<typeof probeBody>) {
  const probe: DuplicateProbe = {
    nameNormalized: normalizeName(input.name), categoryId: input.categoryId, phones: input.phone ? [input.phone] : [],
    point: input.lat !== undefined && input.lng !== undefined ? { lat: input.lat, lng: input.lng } : undefined,
  };
  const ids = new Set<string>();
  const match = toFtsQuery(probe.nameNormalized, 'OR');
  if (match) {
    const r = await env.SEARCH_DB.prepare(
      `SELECT d.business_id AS id FROM listing_search JOIN search_docs d ON d.doc_id = listing_search.rowid
       WHERE listing_search MATCH ? ORDER BY bm25(listing_search, 10.0) LIMIT 20`,
    ).bind(`name : (${match})`).all<{ id: string }>();
    r.results.forEach((x) => ids.add(x.id));
  }
  const lookups = [env.DB.prepare('SELECT id FROM businesses WHERE name_normalized = ? LIMIT 10').bind(probe.nameNormalized)];
  if (input.phone) lookups.push(env.DB.prepare('SELECT business_id AS id FROM business_contacts WHERE value_normalized = ? LIMIT 10').bind(input.phone));
  if (probe.point) {
    const box = boundingBox(probe.point, 300);
    lookups.push(env.DB.prepare('SELECT business_id AS id FROM business_locations WHERE lat BETWEEN ? AND ? AND lng BETWEEN ? AND ? LIMIT 30')
      .bind(box.minLat, box.maxLat, box.minLng, box.maxLng));
  }
  (await env.DB.batch(lookups)).forEach((r) => r.results.forEach((x) => ids.add(x.id as string)));

  const candidates: Candidate[] = [];
  const list = [...ids].slice(0, 60);
  if (list.length) {
    const marks = list.map(() => '?').join(',');
    const [rows, phones] = await env.DB.batch([
      env.DB.prepare(`SELECT b.id, b.slug, b.name, b.name_normalized, b.category_id, l.lat, l.lng FROM businesses b
        LEFT JOIN business_locations l ON l.business_id = b.id AND l.is_primary = 1
        WHERE b.id IN (${marks}) AND b.listing_status = 'published'`).bind(...list),
      env.DB.prepare(`SELECT business_id, value_normalized FROM business_contacts
        WHERE business_id IN (${marks}) AND kind IN ('phone','whatsapp')`).bind(...list),
    ]);
    for (const r of rows!.results as any[]) candidates.push({
      id: r.id, name: r.name, source: 'listing', nameNormalized: r.name_normalized, categoryId: r.category_id,
      phones: (phones!.results as any[]).filter((p) => p.business_id === r.id).map((p) => p.value_normalized),
      point: r.lat === null ? undefined : { lat: r.lat, lng: r.lng },
    });
  }
  const pending = await env.DB.prepare(
    `SELECT id, payload, name_normalized, phone_normalized FROM submissions
     WHERE kind = 'new_listing' AND status IN ('pending','needs_info') AND (name_normalized = ? OR phone_normalized = ?) LIMIT 10`,
  ).bind(probe.nameNormalized, input.phone ?? null).all<any>();
  for (const s of pending.results) {
    const p = JSON.parse(s.payload);
    candidates.push({ id: s.id, name: p.name, source: 'pending', nameNormalized: s.name_normalized, categoryId: p.categoryId,
      phones: s.phone_normalized ? [s.phone_normalized] : [], point: p.lat === undefined ? undefined : { lat: p.lat, lng: p.lng } });
  }
  const matches = rankDuplicates(probe, candidates);
  const slugs = new Map<string, string>();
  if (matches.length) {
    const r = await env.DB.prepare(`SELECT id, slug FROM businesses WHERE id IN (${matches.map(() => '?').join(',')})`)
      .bind(...matches.map((m) => m.id)).all<{ id: string; slug: string }>();
    r.results.forEach((x) => slugs.set(x.id, x.slug));
  }
  // A pending suggestion is unreviewed, so its details are not shown to the public.
  return matches.map((m) => m.source === 'listing' ? { ...m, slug: slugs.get(m.id) }
    : { source: m.source, score: m.score, reasons: ['already waiting for review'], possibleBranch: m.possibleBranch });
}

export const duplicates: Handler = async (c) => {
  const input = await readBody(c.request, probeBody);
  await rateLimit(c, 'duplicates', 60, 3600);
  return json({ matches: await findDuplicates(c.env, input) });
};

const submissionBody = z.object({
  kind: z.enum(['new_listing', 'edit_suggestion']).default('new_listing'),
  businessId: z.string().max(60).optional(),
  name: z.string().trim().min(2).max(120).optional(),
  categoryId: z.string().max(60).optional(),
  areaId: z.string().max(60).optional(),
  landmark: z.string().trim().max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  phone: phoneField.optional(), whatsapp: phoneField.optional(), ...point,
  photos: z.array(z.object({ mediaId: z.string().max(60), uploadToken: z.string().max(80).optional() })).max(2).default([]),
  turnstileToken: z.string().max(3000).optional(),
}).superRefine((v, ctx) => {
  const need = (ok: boolean, path: string, message: string) => { if (!ok) ctx.addIssue({ code: 'custom', path: [path], message }); };
  need((v.lat === undefined) === (v.lng === undefined), 'lat', 'A map pin needs both numbers');
  if (v.kind === 'edit_suggestion') {
    need(!!v.businessId, 'businessId', 'Choose the listing to correct');
    need(v.photos.length === 0, 'photos', 'Photos can only be added to a new listing for now');
    return;
  }
  need(!!v.name, 'name', 'Enter the business name');
  need(!!v.categoryId, 'categoryId', 'Choose a category');
  need(!!v.areaId, 'areaId', 'Choose an area');
  need(!!v.phone || !!v.whatsapp, 'phone', 'Add a phone or WhatsApp number');
  need(!!v.landmark || v.lat !== undefined, 'landmark', 'Drop a map pin or describe a landmark');
});

export const submit: Handler = async (c) => {
  const input = await readBody(c.request, submissionBody);
  await rateLimit(c, 'submit', c.user ? 20 : 5, 24 * 3600);
  await requireHuman(c, input.turnstileToken);
  const db = c.env.DB;
  if (input.kind === 'new_listing') {
    const ok = await db.prepare('SELECT (SELECT 1 FROM categories WHERE id = ?) AS c, (SELECT 1 FROM areas WHERE id = ?) AS a')
      .bind(input.categoryId, input.areaId).first<{ c: number | null; a: number | null }>();
    if (!ok?.c || !ok.a) throw new HttpError(422, 'Unknown category or area');
  } else if (!(await db.prepare(`SELECT 1 FROM businesses WHERE id = ? AND listing_status = 'published'`).bind(input.businessId).first())) {
    throw new HttpError(404, 'Listing not found');
  }
  for (const photo of input.photos) {
    const m = await db.prepare(`SELECT owner_user_id, upload_token_hash FROM media WHERE id = ? AND purpose = 'listing'
      AND deleted_at IS NULL AND id NOT IN (SELECT media_id FROM submission_media)`).bind(photo.mediaId)
      .first<{ owner_user_id: string | null; upload_token_hash: string | null }>();
    const mine = m && ((c.user && m.owner_user_id === c.user.id) ||
      (photo.uploadToken && m.upload_token_hash === (await sha256(photo.uploadToken))));
    if (!mine) throw new HttpError(422, 'A photo could not be attached. Please upload it again.');
  }
  const id = newId('sub'), code = trackingCode();
  const { turnstileToken, photos, ...payload } = input;
  await db.batch([
    db.prepare(`INSERT INTO submissions (id, kind, business_id, submitter_user_id, tracking_code, payload, name_normalized, phone_normalized, created_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).bind(id, input.kind, input.businessId ?? null, c.user?.id ?? null, code,
      JSON.stringify(payload), input.name ? normalizeName(input.name) : null, input.phone ?? input.whatsapp ?? null, c.now),
    ...photos.map((p) => db.prepare('INSERT INTO submission_media (submission_id, media_id) VALUES (?,?)').bind(id, p.mediaId)),
    audit(c.env, c.user?.id ?? null, 'submission.created', 'submission', id),
  ]);
  return json({ trackingCode: code, status: 'pending', message: 'Thank you. A moderator will review it.' }, 201);
};

export const submissionStatus: Handler = async ({ env, params }) => {
  const row = await env.DB.prepare(
    `SELECT s.status, s.review_note, s.created_at, s.decided_at, b.slug
     FROM submissions s LEFT JOIN businesses b ON b.id = s.business_id AND b.listing_status = 'published'
     WHERE s.tracking_code = ?`,
  ).bind(params.code?.toUpperCase()).first();
  if (!row) throw new HttpError(404, 'No submission has that code');
  return json(row);
};

const reportBody = z.object({
  businessId: z.string().max(60), targetType: z.enum(['business', 'update', 'media', 'location']).default('business'),
  targetId: z.string().max(60).optional(),
  reason: z.enum(['wrong_info', 'wrong_location', 'duplicate', 'impersonation', 'spam', 'harmful', 'closed', 'other']),
  details: z.string().trim().max(1000).default(''), turnstileToken: z.string().max(3000).optional(),
});
export const report: Handler = async (c) => {
  const r = await readBody(c.request, reportBody);
  await rateLimit(c, 'report', 10, 24 * 3600);
  await requireHuman(c, r.turnstileToken);
  const res = await c.env.DB.prepare(
    `INSERT INTO reports (id, business_id, target_type, target_id, reason, details, reporter_user_id, created_at)
     SELECT ?, id, ?, ?, ?, ?, ?, ? FROM businesses WHERE id = ? AND listing_status = 'published'`,
  ).bind(newId('rep'), r.targetType, r.targetId ?? r.businessId, r.reason, r.details, c.user?.id ?? null, c.now, r.businessId).run();
  if (!res.meta.changes) throw new HttpError(404, 'Listing not found');
  return json({ ok: true }, 201);
};

const claimBody = z.object({
  businessId: z.string().max(60), relationship: z.enum(['owner', 'manager', 'representative']),
  contactPhone: phoneField, statement: z.string().trim().max(1000).default(''),
  evidence: z.array(z.string().max(60)).max(3).default([]),
});
export const claim: Handler = async (c) => {
  const user = requireUser(c); // Journey D: claiming always needs an account
  const input = await readBody(c.request, claimBody);
  await rateLimit(c, 'claim', 5, 24 * 3600);
  const db = c.env.DB;
  const state = await db.prepare(
    `SELECT (SELECT 1 FROM claims WHERE business_id = b.id AND claimant_id = ?1 AND status IN ('pending','needs_info')) AS open,
            (SELECT 1 FROM business_members WHERE business_id = b.id AND user_id = ?1 AND status = 'active') AS member
     FROM businesses b WHERE b.id = ?2 AND b.listing_status = 'published'`,
  ).bind(user.id, input.businessId).first<{ open: number | null; member: number | null }>();
  if (!state) throw new HttpError(404, 'Listing not found');
  if (state.open) throw new HttpError(409, 'You already have a claim waiting for review');
  if (state.member) throw new HttpError(409, 'You already manage this business');
  for (const mediaId of input.evidence) {
    const mine = await db.prepare(`SELECT 1 FROM media WHERE id = ? AND owner_user_id = ? AND purpose = 'claim_evidence'
      AND deleted_at IS NULL`).bind(mediaId, user.id).first();
    if (!mine) throw new HttpError(422, 'Evidence could not be attached. Please upload it again.');
  }
  const id = newId('clm');
  await db.batch([
    db.prepare('INSERT INTO claims (id, business_id, claimant_id, relationship, contact_phone, statement, created_at) VALUES (?,?,?,?,?,?,?)')
      .bind(id, input.businessId, user.id, input.relationship, input.contactPhone, input.statement, c.now),
    ...input.evidence.map((mediaId) => db.prepare('INSERT INTO claim_evidence (id, claim_id, media_id) VALUES (?,?,?)')
      .bind(newId('evd'), id, mediaId)),
    refreshVerification(c.env, input.businessId),
    audit(c.env, user.id, 'claim.created', 'claim', id, { businessId: input.businessId }),
  ]);
  return json({ id, status: 'pending' }, 201);
};

const MAX_IMAGE = 600_000, MAX_THUMB = 80_000;
async function readImage(c: Ctx, max: number) {
  if (Number(c.request.headers.get('content-length') ?? 0) > max) throw new HttpError(413, 'Photo is too large');
  const bytes = new Uint8Array(await c.request.arrayBuffer());
  if (bytes.length > max) throw new HttpError(413, 'Photo is too large');
  const info = inspectImage(bytes);
  if (!info) throw new HttpError(415, 'Upload a JPEG or WebP photo');
  if (info.hasMetadata) throw new HttpError(422, 'Remove photo metadata before uploading');
  return { bytes, mime: info.mime };
}

export const upload: Handler = async (c) => {
  const purpose = z.enum(['listing', 'update', 'claim_evidence']).catch('listing').parse(c.url.searchParams.get('purpose'));
  if (purpose !== 'listing') requireUser(c);
  await rateLimit(c, 'upload', c.user ? 40 : 6, 24 * 3600);
  await requireHuman(c, c.request.headers.get('x-turnstile-token'));
  const { bytes, mime } = await readImage(c, MAX_IMAGE);
  const id = newId('med'), token = randomToken(24);
  const key = `${purpose === 'claim_evidence' ? 'private' : 'photos'}/${id}`;
  await mediaStore(c.env).put(key, bytes, mime);
  await c.env.DB.prepare(
    `INSERT INTO media (id, owner_user_id, upload_token_hash, purpose, storage_key, mime, bytes, visibility, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
  ).bind(id, c.user?.id ?? null, await sha256(token), purpose, key, mime, bytes.length,
    purpose === 'claim_evidence' ? 'private' : 'public', c.now).run();
  return json({ mediaId: id, uploadToken: token }, 201);
};

export const uploadThumb: Handler = async (c) => {
  const m = await c.env.DB.prepare(
    `SELECT storage_key, owner_user_id, upload_token_hash, thumb_key, moderation_state,
       EXISTS (SELECT 1 FROM submission_media WHERE media_id = media.id) AS submitted
     FROM media WHERE id = ? AND deleted_at IS NULL`).bind(c.params.id).first<any>();
  const token = c.request.headers.get('x-upload-token');
  const mine = m && ((c.user && m.owner_user_id === c.user.id) || (token && m.upload_token_hash === (await sha256(token))));
  if (!mine) throw new HttpError(403, 'Not your upload');
  if (m.thumb_key) throw new HttpError(409, 'Thumbnail already added');
  // A thumbnail added after review would be an image no moderator has seen.
  if (m.moderation_state !== 'pending' || m.submitted) throw new HttpError(409, 'Add the thumbnail before submitting the photo');
  const { bytes, mime } = await readImage(c, MAX_THUMB);
  const key = `${m.storage_key}.thumb`;
  await mediaStore(c.env).put(key, bytes, mime);
  await c.env.DB.prepare('UPDATE media SET thumb_key = ? WHERE id = ?').bind(key, c.params.id).run();
  return json({ ok: true }, 201);
};

export const serveMedia: Handler = async (c) => {
  const m = await c.env.DB.prepare(
    'SELECT storage_key, thumb_key, mime, visibility, moderation_state, owner_user_id FROM media WHERE id = ? AND deleted_at IS NULL',
  ).bind(c.params.id).first<any>();
  if (!m) throw new HttpError(404, 'Not found');
  const open = m.visibility === 'public' && m.moderation_state === 'approved';
  const staff = c.user && c.user.role !== 'user';
  if (!open && !staff && !(c.user && c.user.id === m.owner_user_id)) throw new HttpError(404, 'Not found');
  const key = c.url.pathname.endsWith('/thumb') ? (m.thumb_key ?? m.storage_key) : m.storage_key;
  const body = await mediaStore(c.env).get(key);
  if (!body) throw new HttpError(404, 'Not found');
  return new Response(body, { headers: {
    'content-type': m.mime, 'x-content-type-options': 'nosniff',
    'cache-control': open ? 'public, max-age=86400' : 'private, no-store',
  } });
};
