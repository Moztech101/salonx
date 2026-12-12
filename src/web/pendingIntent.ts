// FR-031 and FR-032: remember what a signed-out visitor wanted, then do it after sign-in.
export interface Intent { action: 'follow' | 'save'; businessId: string; returnTo: string }
export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

const KEY = 'sx.intent';
const TTL_MS = 30 * 60 * 1000;

export function rememberIntent(store: Store, intent: Intent, now = Date.now()): void {
  store.setItem(KEY, JSON.stringify({ ...intent, expires: now + TTL_MS }));
}

export async function completeIntent(
  store: Store, request: (path: string, method: 'PUT') => Promise<boolean>, now = Date.now(),
): Promise<Intent | null> {
  const raw = store.getItem(KEY);
  if (!raw) return null;
  let saved: Intent & { expires: number };
  try { saved = JSON.parse(raw); } catch { store.removeItem(KEY); return null; }
  if (saved.expires < now || !['follow', 'save'].includes(saved.action)) { store.removeItem(KEY); return null; }
  const list = saved.action === 'follow' ? 'follows' : 'saved';
  // PUT is safe to repeat, so keep the intent until the server confirms it.
  const ok = await request(`/api/me/${list}/${encodeURIComponent(saved.businessId)}`, 'PUT');
  if (!ok) return null;
  store.removeItem(KEY);
  return { action: saved.action, businessId: saved.businessId, returnTo: saved.returnTo.startsWith('/') && !saved.returnTo.startsWith('//') ? saved.returnTo : '/' };
}
