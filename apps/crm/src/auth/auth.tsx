import type { LoginInput } from '@interviewforge/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, type ReactNode } from 'react';
import { api, refreshSession, setAccessToken } from '../lib/api';

export type Staff = { id: string; email: string; name: string; roles: string[] };
type Me = { user: Staff; permissions: string[]; accessToken: string };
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
      const d = await refreshSession<Me>();
      return d && { user: d.user, permissions: d.permissions };
    },
    staleTime: Infinity, // refreshing rotates the refresh token, so only do it on load
    retry: false,
  });

  const loginM = useMutation({
    mutationFn: (i: LoginInput) => api<Me>('/auth/login', { method: 'POST', body: i }),
    onSuccess: (d) => qc.setQueryData(['me'], { user: d.user, permissions: d.permissions }),
  });
  const logoutM = useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST' }),
    onSettled: () => { setAccessToken(null); qc.clear(); qc.setQueryData(['me'], null); },
  });

  const session = me.data ?? null;
  return (
    <Ctx.Provider value={{ session, loading: me.isLoading, can: (p) => !!session?.permissions.includes(p), login: async (i) => void (await loginM.mutateAsync(i)), logout: () => logoutM.mutateAsync() }}>
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
};
