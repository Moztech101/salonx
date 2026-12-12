// Sign-in, profile, follow, save, notifications (FR-030 to FR-034).
import { z } from 'zod';
import { newId, sha256 } from '../lib/crypto';
import { verifyIdToken } from '../lib/firebase';
import { rateLimit } from '../lib/guard';
import { HttpError, json, readBody, requireUser, type Handler } from '../lib/http';
import { cookie, createSession, readToken, SESSION_SECONDS } from '../lib/session';

export const signIn: Handler = async (c) => {
  const { idToken } = await readBody(c.request, z.object({ idToken: z.string().min(20).max(5000) }));
  await rateLimit(c, 'signin', 20, 3600);
  const who = await verifyIdToken(idToken, c.env.FIREBASE_PROJECT_ID, c.now);
  // An unverified email address is not proof of identity yet.
  if (who.email && !who.emailVerified) throw new HttpError(403, 'Please confirm your email address, then sign in');
  const name = (who.name || who.email?.split('@')[0] || 'SaloneX user').slice(0, 80);
  const user = await c.env.DB.prepare(
    `INSERT INTO users (id, firebase_uid, email, email_verified, display_name) VALUES (?,?,?,?,?)
     ON CONFLICT (firebase_uid) DO UPDATE SET email = excluded.email, email_verified = excluded.email_verified, updated_at = unixepoch()
     RETURNING id, status, display_name, role`,
  ).bind(newId('usr'), who.uid, who.email, who.emailVerified ? 1 : 0, name).first<any>();
  if (user.status !== 'active') throw new HttpError(403, 'This account is not active');
  const token = await createSession(c.env, user.id, c.now);
  return json({ user }, 200, { 'set-cookie': cookie(token, SESSION_SECONDS) });
};

export const signOut: Handler = async (c) => {
  const token = readToken(c.request);
  if (token) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
  return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
};

/** Returns everything the settings screen can change, so it can show current values. */
export const me: Handler = async (c) => {
  if (!c.user) return json({ user: null });
  const db = c.env.DB, id = c.user.id;
  const [profile, interests] = await db.batch([
    db.prepare(`SELECT bio, coalesce((SELECT followed_updates FROM notification_preferences WHERE user_id = users.id), 1) AS followed_updates
      FROM users WHERE id = ?`).bind(id),
    db.prepare('SELECT category_id FROM user_interests WHERE user_id = ?').bind(id),
  ]);
  const row = profile!.results[0] as { bio: string | null; followed_updates: number };
  return json({ user: { ...c.user, bio: row.bio, followed_updates: row.followed_updates,
    interests: interests!.results.map((r) => r.category_id) } });
};

export const updateMe: Handler = async (c) => {
  const u = requireUser(c);
  const p = await readBody(c.request, z.object({
    displayName: z.string().trim().min(1).max(80).optional(), bio: z.string().trim().max(300).optional(),
    personalisation: z.boolean().optional(), resetPersonalisation: z.boolean().optional(),
    followedUpdates: z.boolean().optional(), interests: z.array(z.string().max(60)).max(20).optional(),
  }));
  const db = c.env.DB;
  const ops = [db.prepare(
    `UPDATE users SET display_name = coalesce(?, display_name), bio = coalesce(?, bio),
       personalisation_enabled = coalesce(?, personalisation_enabled), updated_at = ? WHERE id = ?`,
  ).bind(p.displayName ?? null, p.bio ?? null, p.personalisation === undefined ? null : Number(p.personalisation), c.now, u.id)];
  if (p.resetPersonalisation || p.personalisation === false) {
    ops.push(db.prepare('DELETE FROM user_signals WHERE user_id = ?').bind(u.id),
      db.prepare('UPDATE users SET signals_reset_at = ? WHERE id = ?').bind(c.now, u.id));
  }
  if (p.followedUpdates !== undefined) ops.push(db.prepare(
    `INSERT INTO notification_preferences (user_id, followed_updates) VALUES (?,?)
     ON CONFLICT (user_id) DO UPDATE SET followed_updates = excluded.followed_updates`,
  ).bind(u.id, Number(p.followedUpdates)));
  if (p.interests) ops.push(db.prepare('DELETE FROM user_interests WHERE user_id = ?').bind(u.id),
    ...p.interests.map((id) => db.prepare('INSERT OR IGNORE INTO user_interests (user_id, category_id) SELECT ?, id FROM categories WHERE id = ?').bind(u.id, id)));
  await db.batch(ops);
  return json({ ok: true });
};

/** Removes personal data but keeps moderation history, which refers only to the internal id. */
export const deleteMe: Handler = async (c) => {
  const u = requireUser(c);
  const db = c.env.DB;
  await db.batch([
    ...['sessions', 'follows', 'saved_items', 'user_interests', 'user_signals', 'notifications', 'notification_state', 'notification_preferences']
      .map((t) => db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(u.id)),
    db.prepare(`UPDATE claims SET status = CASE WHEN status = 'approved' THEN 'revoked' ELSE 'withdrawn' END,
      contact_phone = '', statement = '', decided_at = ? WHERE claimant_id = ?`).bind(c.now, u.id),
    db.prepare(`UPDATE users SET status = 'deleted', email = NULL, phone = NULL, bio = NULL, avatar_media_id = NULL,
      display_name = 'Deleted user', firebase_uid = 'deleted:' || id, updated_at = ? WHERE id = ?`).bind(c.now, u.id),
    db.prepare(`UPDATE businesses SET verification_status = 'unclaimed' WHERE verification_status IN ('verified','claim_pending')
      AND id IN (SELECT business_id FROM claims WHERE claimant_id = ?1)
      AND id NOT IN (SELECT business_id FROM business_members WHERE status = 'active')`).bind(u.id),
  ]);
  return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
};

const table = (list: string | undefined) => {
  if (list === 'follows') return 'follows';
  if (list === 'saved') return 'saved_items';
  throw new HttpError(404, 'Not found');
};

export const addToList: Handler = async (c) => {
  const u = requireUser(c);
  const t = table(c.params.list), id = c.params.id;
  if (!(await c.env.DB.prepare(`SELECT 1 FROM businesses WHERE id = ? AND listing_status = 'published'`).bind(id).first())) {
    throw new HttpError(404, 'Listing not found');
  }
  const r = await c.env.DB.prepare(`INSERT OR IGNORE INTO ${t} (user_id, business_id, created_at) VALUES (?,?,?)`).bind(u.id, id, c.now).run();
  if (r.meta.changes && u.personalisation_enabled) {
    await c.env.DB.prepare('INSERT INTO user_signals (user_id, signal, category_id) SELECT ?, ?, category_id FROM businesses WHERE id = ?')
      .bind(u.id, t === 'follows' ? 'follow' : 'save', id).run();
  }
  return json({ ok: true });
};

export const removeFromList: Handler = async (c) => {
  const u = requireUser(c);
  await c.env.DB.prepare(`DELETE FROM ${table(c.params.list)} WHERE user_id = ? AND business_id = ?`).bind(u.id, c.params.id).run();
  return json({ ok: true });
};

export const library: Handler = async (c) => {
  const u = requireUser(c);
  const q = (t: string) => c.env.DB.prepare(
    `SELECT b.id, b.slug, b.name, x.created_at FROM ${t} x JOIN businesses b ON b.id = x.business_id
     WHERE x.user_id = ? AND b.listing_status = 'published' ORDER BY x.created_at DESC LIMIT 100`).bind(u.id);
  const [follows, saved] = await c.env.DB.batch([q('follows'), q('saved_items')]);
  return json({ follows: follows!.results, saved: saved!.results });
};

/** Follower updates are read live; personal decisions are stored rows. */
export const notifications: Handler = async (c) => {
  const u = requireUser(c);
  const db = c.env.DB;
  const [updates, personal] = await db.batch([
    db.prepare(
      `SELECT p.id, p.body, p.published_at, b.name AS business_name, b.slug,
              p.published_at > coalesce((SELECT updates_seen_at FROM notification_state WHERE user_id = ?1), 0) AS unread
       FROM follows f
       -- CROSS JOIN tells SQLite to start from this user's follows, not from every update on the platform.
       CROSS JOIN business_updates p ON p.business_id = f.business_id AND p.status = 'published' AND p.published_at >= f.created_at
       JOIN businesses b ON b.id = p.business_id AND b.listing_status = 'published'
       WHERE f.user_id = ?1 AND (p.expires_at IS NULL OR p.expires_at > ?2)
         AND coalesce((SELECT followed_updates FROM notification_preferences WHERE user_id = ?1), 1) = 1
       ORDER BY p.published_at DESC LIMIT 30`).bind(u.id, c.now),
    db.prepare('SELECT id, type, title, source_type, source_id, created_at, read_at IS NULL AS unread FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30').bind(u.id),
  ]);
  return json({ updates: updates!.results, personal: personal!.results });
};

export const markSeen: Handler = async (c) => {
  const u = requireUser(c);
  const db = c.env.DB;
  await db.batch([
    db.prepare(`INSERT INTO notification_state (user_id, updates_seen_at) VALUES (?,?)
      ON CONFLICT (user_id) DO UPDATE SET updates_seen_at = excluded.updates_seen_at`).bind(u.id, c.now),
    db.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').bind(c.now, u.id),
  ]);
  return json({ ok: true });
};
