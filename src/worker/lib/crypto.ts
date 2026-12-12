export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export function randomToken(bytes = 32): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/** Short code people can read over the phone. No 0/O or 1/I. */
export function trackingCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = crypto.getRandomValues(new Uint8Array(10));
  const s = [...b].map((x) => alphabet[x % alphabet.length]).join('');
  return `SX-${s.slice(0, 5)}-${s.slice(5)}`;
}
export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;
