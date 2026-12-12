// Who is signed in. One place, shared by every screen.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { get, send, type SessionUser } from './api';
import { navigate } from './nav';
import { completeIntent, rememberIntent, type Store } from './pendingIntent';

export type ListName = 'follows' | 'saved';
interface Library { follows: Set<string>; saved: Set<string> }
const empty = (): Library => ({ follows: new Set(), saved: new Set() });

/** localStorage can be missing or blocked (private windows), so every use is guarded. */
const store: Store = {
  getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignored */ } },
  removeItem: (k) => { try { localStorage.removeItem(k); } catch { /* ignored */ } },
};

interface Session {
  user: SessionUser | null; ready: boolean;
  signInOpen: boolean; openSignIn: () => void; closeSignIn: () => void;
  refresh: () => Promise<void>; signOut: () => Promise<void>;
  library: Library;
  /** Follow or save. Signed-out visitors are asked to sign in and the action is finished afterwards. */
  toggle: (list: ListName, businessId: string, returnTo: string) => Promise<void>;
}
const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);
  const [signInOpen, setOpen] = useState(false);
  const [library, setLibrary] = useState<Library>(empty);

  const refresh = useCallback(async () => {
    try { setUser((await get<{ user: SessionUser | null }>('/api/me')).user); }
    catch { setUser(null); }
    setReady(true);
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const loadLibrary = useCallback(async () => {
    try {
      const l = await get<{ follows: { id: string }[]; saved: { id: string }[] }>('/api/me/library');
      setLibrary({ follows: new Set(l.follows.map((x) => x.id)), saved: new Set(l.saved.map((x) => x.id)) });
    } catch { /* the buttons simply start unselected */ }
  }, []);

  // When someone signs in: finish what they were trying to do, then load their lists.
  useEffect(() => {
    if (!user) { setLibrary(empty()); return; }
    void (async () => {
      const done = await completeIntent(store, async (path, method) => { try { await send(method, path); return true; } catch { return false; } });
      await loadLibrary();
      if (done) navigate(done.returnTo);
    })();
  }, [user?.id, loadLibrary]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = useCallback(async (list: ListName, businessId: string, returnTo: string) => {
    if (!user) {
      rememberIntent(store, { action: list === 'follows' ? 'follow' : 'save', businessId, returnTo });
      setOpen(true);
      return;
    }
    const has = library[list].has(businessId);
    setLibrary((old) => { const next = new Set(old[list]); if (has) next.delete(businessId); else next.add(businessId); return { ...old, [list]: next }; });
    try { await send(has ? 'DELETE' : 'PUT', `/api/me/${list}/${encodeURIComponent(businessId)}`); }
    catch { await loadLibrary(); } // put the button back to what the server says
  }, [user, library, loadLibrary]);

  const value = useMemo<Session>(() => ({
    user, ready, signInOpen, library, toggle,
    openSignIn: () => setOpen(true), closeSignIn: () => setOpen(false), refresh,
    signOut: async () => { try { await send('DELETE', '/api/auth/session'); } finally { setUser(null); } },
  }), [user, ready, signInOpen, library, toggle, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession must be used inside SessionProvider');
  return s;
}
