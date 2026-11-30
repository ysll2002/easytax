import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, loadToken, saveToken, setUnauthorisedHandler, type User } from './api';

type AuthState = {
  ready: boolean;
  signedIn: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  const signOut = useCallback(async () => { await saveToken(null); setSignedIn(false); }, []);

  useEffect(() => {
    setUnauthorisedHandler(() => { void signOut(); });
    loadToken().then(t => { setSignedIn(!!t); setReady(true); });
  }, [signOut]);

  const value = useMemo<AuthState>(() => ({
    ready,
    signedIn,
    async signIn(email, password) {
      const r = await api<{ token: string; user: User }>('/auth/login', { method: 'POST', body: { email, password } });
      await saveToken(r.token);
      setSignedIn(true);
    },
    async register(name, email, password) {
      const r = await api<{ token: string; user: User }>('/auth/register', { method: 'POST', body: { name, email, password } });
      await saveToken(r.token);
      setSignedIn(true);
    },
    signOut,
  }), [ready, signedIn, signOut]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
