// Who is signed in. One place, shared by every screen.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { get, send, type SessionUser } from './api';

interface Session {
  user: SessionUser | null; ready: boolean;
  signInOpen: boolean; openSignIn: () => void; closeSignIn: () => void;
  refresh: () => Promise<void>; signOut: () => Promise<void>;
}
const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);
  const [signInOpen, setOpen] = useState(false);

  const refresh = useCallback(async () => {
    try { setUser((await get<{ user: SessionUser | null }>('/api/me')).user); }
    catch { setUser(null); }
    setReady(true);
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const value = useMemo<Session>(() => ({
    user, ready, signInOpen,
    openSignIn: () => setOpen(true), closeSignIn: () => setOpen(false), refresh,
    signOut: async () => { try { await send('DELETE', '/api/auth/session'); } finally { setUser(null); } },
  }), [user, ready, signInOpen, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession must be used inside SessionProvider');
  return s;
}
