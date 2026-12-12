import type { Env, User } from '../env';
import { randomToken, sha256 } from './crypto';

const COOKIE = '__Host-sx';
export const SESSION_SECONDS = 30 * 24 * 3600;

export const readToken = (request: Request) =>
  (request.headers.get('cookie') ?? '').split(';').map((p) => p.trim())
    .find((p) => p.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? null;

export const cookie = (value: string, maxAge: number) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

export async function createSession(env: Env, userId: string, now: number): Promise<string> {
  const token = randomToken();
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)')
    .bind(await sha256(token), userId, now, now + SESSION_SECONDS).run();
  return token;
}

export async function currentUser(env: Env, request: Request, now: number): Promise<User | null> {
  const token = readToken(request);
  if (!token) return null;
  return env.DB.prepare(
    `SELECT u.id, u.display_name, u.email, u.role, u.personalisation_enabled
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.status = 'active'`,
  ).bind(await sha256(token), now).first<User>();
}
