// Nightly tidy-up. It works in small batches to stay inside free-plan per-request limits.
import type { Env } from '../env';
import { mediaStore } from './store';

export async function cleanup(env: Env, now: number): Promise<void> {
  const day = 86400;
  const { results } = await env.DB.prepare(
    `SELECT id, storage_key, thumb_key FROM media m
     WHERE deleted_at IS NULL AND (
       -- uploaded but never attached to anything
       (moderation_state = 'pending' AND created_at < ?1
         AND NOT EXISTS (SELECT 1 FROM submission_media s WHERE s.media_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM claim_evidence e WHERE e.media_id = m.id))
       -- rejected photos are kept 30 days after the decision, in case of appeal
       OR (moderation_state = 'rejected' AND coalesce(moderated_at, created_at) < ?2)
       -- ownership evidence is removed 90 days after the decision
       OR (purpose = 'claim_evidence' AND EXISTS (SELECT 1 FROM claim_evidence e JOIN claims c ON c.id = e.claim_id
             WHERE e.media_id = m.id AND c.decided_at < ?3))
     ) LIMIT 15`,
  ).bind(now - day, now - 30 * day, now - 90 * day).all<{ id: string; storage_key: string; thumb_key: string | null }>();

  if (results.length && (env.MEDIA || env.MEDIA_KV)) {
    const store = mediaStore(env);
    for (const m of results) {
      await store.delete(m.storage_key);
      if (m.thumb_key) await store.delete(m.thumb_key);
      await env.DB.prepare('UPDATE media SET deleted_at = ? WHERE id = ?').bind(now, m.id).run();
    }
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
    env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(now - 2 * day),
    env.DB.prepare('DELETE FROM user_signals WHERE created_at < ?').bind(now - 180 * day),
  ]);
}
