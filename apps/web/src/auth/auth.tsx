import type { LoginInput } from '@interviewforge/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, type ReactNode } from 'react';
import { api, ApiError, setCsrf } from '../lib/api';

export type User = { id: string; email: string; name: string; emailVerified: boolean; roles: string[] };
type Me = { user: User; csrfToken: string };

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
    queryFn: async () => {
      try {
        const d = await api<Me>('/auth/me');
        setCsrf(d.csrfToken);
        return d.user;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 60_000,
    retry: false,
  });

  const loginM = useMutation({
    mutationFn: (i: LoginInput) => api<Me>('/auth/login', { method: 'POST', body: i }),
    onSuccess: (d) => { setCsrf(d.csrfToken); qc.setQueryData(['me'], d.user); },
  });
  const logoutM = useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST' }),
    onSettled: () => { setCsrf(null); qc.clear(); qc.setQueryData(['me'], null); },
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
