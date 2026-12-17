import type { LoginInput } from '@interviewforge/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, type ReactNode } from 'react';
import { api, ApiError, setCsrf } from '../lib/api';

export type Staff = { id: string; email: string; name: string; roles: string[] };
type Me = { user: Staff; permissions?: string[]; csrfToken: string };
type Session = { user: Staff; permissions: string[] };

type AuthCtx = {
  session: Session | null;
  loading: boolean;
  can: (permission: string) => boolean;
  login: (i: LoginInput) => Promise<void>;
  logout: () => Promise<void>;
};
const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const me = useQuery({
    queryKey: ['me'],
    queryFn: async (): Promise<Session | null> => {
      try {
        const d = await api<Me>('/auth/me');
        setCsrf(d.csrfToken);
        return { user: d.user, permissions: d.permissions ?? [] };
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 60_000,
    retry: false,
  });

  const loginM = useMutation({
    mutationFn: async (i: LoginInput) => {
      await api<Me>('/auth/login', { method: 'POST', body: i }).then((d) => setCsrf(d.csrfToken));
      // Login response has no permissions; /me is the single source for them.
      await qc.invalidateQueries({ queryKey: ['me'] });
    },
  });
  const logoutM = useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST' }),
    onSettled: () => { setCsrf(null); qc.clear(); qc.setQueryData(['me'], null); },
  });

  const session = me.data ?? null;
  return (
    <Ctx.Provider value={{ session, loading: me.isLoading, can: (p) => !!session?.permissions.includes(p), login: (i) => loginM.mutateAsync(i), logout: () => logoutM.mutateAsync() }}>
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
};
