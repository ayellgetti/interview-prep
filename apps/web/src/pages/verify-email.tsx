import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { AuthShell } from '../components/auth-shell';
import { api, ApiError } from '../lib/api';

export function VerifyEmailPage() {
  const token = useSearchParams()[0].get('token') ?? '';
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['verify-email', token],
    enabled: !!token,
    retry: false,
    staleTime: Infinity, // tokens are single-use: never refetch
    queryFn: async () => { await api('/auth/verify-email', { method: 'POST', body: { token } }); await qc.invalidateQueries({ queryKey: ['me'] }); return true; },
  });
  return (
    <AuthShell title="Email verification">
      {!token || q.isError ? (
        <p role="alert" className="text-sm text-danger">{q.error instanceof ApiError ? q.error.message : 'This verification link is invalid.'}</p>
      ) : q.isSuccess ? (
        <p className="text-sm">Your email is verified. <Link to="/dashboard" className="text-primary hover:underline">Continue</Link></p>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">Verifying…</p>
      )}
    </AuthShell>
  );
}
