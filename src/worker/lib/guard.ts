import { sha256 } from './crypto';
import { HttpError, type Ctx } from './http';

/** At most `limit` actions per window, counted per user (or per hashed IP when signed out). */
export async function rateLimit(c: Ctx, action: string, limit: number, windowSeconds: number): Promise<void> {
  const who = c.user?.id ?? (await sha256(`${c.env.RATE_SALT}:${c.request.headers.get('cf-connecting-ip') ?? 'local'}`));
  const start = c.now - (c.now % windowSeconds);
  const row = await c.env.DB.prepare(
    `INSERT INTO rate_limits (bucket, window_start) VALUES (?, ?)
     ON CONFLICT (bucket, window_start) DO UPDATE SET hits = hits + 1 RETURNING hits`,
  ).bind(`${action}:${who}`, start).first<{ hits: number }>();
  if ((row?.hits ?? 0) > limit) throw new HttpError(429, 'Too many attempts. Please try again later.');
}

/** Cloudflare Turnstile: proves a signed-out form was sent by a person. Tokens work once. */
export async function requireHuman(c: Ctx, token: string | null | undefined): Promise<void> {
  if (c.user) return;
  if (!token) throw new HttpError(403, 'Please complete the verification check');
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret: c.env.TURNSTILE_SECRET, response: token }),
  });
  const body = (await res.json()) as { success?: boolean };
  if (!body.success) throw new HttpError(403, 'Verification failed. Please try again.');
}
