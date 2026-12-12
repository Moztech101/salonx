import type { ZodType, ZodTypeDef } from 'zod';
import type { Env, User } from '../env';

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) { super(message); }
}
export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });

export interface Ctx { request: Request; env: Env; url: URL; params: Record<string, string>; user: User | null; now: number }
export type Handler = (c: Ctx) => Promise<Response>;

export async function readBody<T>(request: Request, schema: ZodType<T, ZodTypeDef, unknown>): Promise<T> {
  const text = await request.text();
  if (text.length > 20_000) throw new HttpError(413, 'Request is too large');
  let raw: unknown;
  try { raw = JSON.parse(text || '{}'); } catch { throw new HttpError(400, 'Body must be JSON'); }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(422, 'Please check the highlighted fields',
      parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
  }
  return parsed.data;
}

export function requireUser(c: Ctx): User {
  if (!c.user) throw new HttpError(401, 'Please sign in');
  return c.user;
}
export function requireStaff(c: Ctx): User {
  const u = requireUser(c);
  if (u.role !== 'moderator' && u.role !== 'admin') throw new HttpError(403, 'Moderators only');
  return u;
}
/** Server-side check on every management request (FR-026). Hiding a button is not security. */
export async function requireManager(c: Ctx, businessId: string): Promise<User> {
  const u = requireUser(c);
  const row = await c.env.DB.prepare(
    `SELECT 1 FROM business_members m JOIN businesses b ON b.id = m.business_id
     WHERE m.business_id = ? AND m.user_id = ? AND m.status = 'active' AND b.listing_status IN ('published','hidden')`,
  ).bind(businessId, u.id).first();
  if (!row) throw new HttpError(403, 'You do not manage this business');
  return u;
}
