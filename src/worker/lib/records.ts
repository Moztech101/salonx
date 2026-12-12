import type { Env } from '../env';
import { newId } from './crypto';

export const audit = (env: Env, actor: string | null, action: string, type: string, id: string, data: unknown = {}) =>
  env.DB.prepare('INSERT INTO audit_events (actor_user_id, action, entity_type, entity_id, data) VALUES (?,?,?,?,?)')
    .bind(actor, action, type, id, JSON.stringify(data));

export const notify = (env: Env, userId: string, type: string, sourceType: string, sourceId: string, title: string) =>
  env.DB.prepare('INSERT INTO notifications (id, user_id, type, source_type, source_id, title) VALUES (?,?,?,?,?,?)')
    .bind(newId('ntf'), userId, type, sourceType, sourceId, title);

/** The verification badge is always worked out from facts. A moderator-set "disputed" is kept. */
export const refreshVerification = (env: Env, businessId: string) =>
  env.DB.prepare(
    `UPDATE businesses SET verification_status = CASE
       WHEN verification_status = 'disputed' THEN 'disputed'
       WHEN EXISTS (SELECT 1 FROM business_members WHERE business_id = ?1 AND status = 'active') THEN 'verified'
       WHEN EXISTS (SELECT 1 FROM claims WHERE business_id = ?1 AND status IN ('pending','needs_info')) THEN 'claim_pending'
       ELSE 'unclaimed' END
     WHERE id = ?1`,
  ).bind(businessId);
