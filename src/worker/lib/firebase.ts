// Verifies a Firebase ID token with the built-in Web Crypto API.
// Firebase handles passwords and Google sign-in, so this Worker never hashes a password.
import { HttpError } from './http';

const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
type Jwk = JsonWebKey & { kid: string };
export type KeySource = (kid: string) => Promise<Jwk | undefined>;

let cache: { keys: Jwk[]; expires: number } | null = null;
export const googleKeys: KeySource = async (kid) => {
  if (!cache || cache.expires < Date.now() || !cache.keys.some((k) => k.kid === kid)) {
    const res = await fetch(JWKS_URL);
    if (!res.ok) throw new HttpError(503, 'Sign-in is temporarily unavailable');
    const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') ?? '')?.[1] ?? 3600);
    cache = { keys: ((await res.json()) as { keys: Jwk[] }).keys, expires: Date.now() + maxAge * 1000 };
  }
  return cache.keys.find((k) => k.kid === kid);
};

const decode = (part: string) =>
  Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const decodeJson = (part: string) => JSON.parse(new TextDecoder().decode(decode(part)));

export interface Identity { uid: string; email: string | null; emailVerified: boolean; name: string | null }

export async function verifyIdToken(token: string, projectId: string, now: number, keys: KeySource = googleKeys): Promise<Identity> {
  const bad = () => new HttpError(401, 'Sign-in could not be verified');
  const parts = token.split('.');
  if (parts.length !== 3) throw bad();
  const [h, p, s] = parts as [string, string, string];
  let header: any, claims: any, signature: Uint8Array<ArrayBuffer>;
  try { header = decodeJson(h); claims = decodeJson(p); signature = decode(s); } catch { throw bad(); }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw bad();
  const jwk = await keys(header.kid);
  if (!jwk) throw bad();
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, new TextEncoder().encode(`${h}.${p}`));
  if (!ok) throw bad();
  if (claims.aud !== projectId || claims.iss !== `https://securetoken.google.com/${projectId}`) throw bad();
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128) throw bad();
  if (!(claims.exp > now) || !(claims.iat <= now + 60) || !(claims.auth_time <= now + 60)) throw bad();
  if (now - claims.auth_time > 300) throw new HttpError(401, 'Please sign in again');
  return { uid: claims.sub, email: claims.email ?? null, emailVerified: claims.email_verified === true, name: claims.name ?? null };
}
