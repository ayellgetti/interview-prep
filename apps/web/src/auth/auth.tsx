import type { LoginInput } from '@interviewforge/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, type ReactNode } from 'react';
import { api, refreshSession, setAccessToken } from '../lib/api';

export type User = { id: string; email: string; name: string; emailVerified: boolean; roles: string[] };
type Me = { user: User; accessToken: string };

type AuthCtx = {
  user: User | null;
  loading: boolean;
  login: (i: LoginInput) => Promise<void>;
  logout: () => Promise<void>;
};
const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const me = useQuery({
    queryKey: ['me'],
    // No access token survives a page load, so the refresh cookie is the source of truth for "signed in".
    queryFn: async () => (await refreshSession<Me>())?.user ?? null,
    staleTime: Infinity, // refreshing rotates the refresh token, so only do it on load
    retry: false,
  });

  const loginM = useMutation({
    mutationFn: (i: LoginInput) => api<Me>('/auth/login', { method: 'POST', body: i }),
    onSuccess: (d) => qc.setQueryData(['me'], d.user),
  });
  const logoutM = useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST' }),
    onSettled: () => { setAccessToken(null); qc.clear(); qc.setQueryData(['me'], null); },
  });

  return (
    <Ctx.Provider value={{ user: me.data ?? null, loading: me.isLoading, login: async (i) => void (await loginM.mutateAsync(i)), logout: () => logoutM.mutateAsync() }}>
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
};
