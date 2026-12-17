import { Card } from '@interviewforge/ui';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/auth';
import { api } from '../lib/api';

type Overview = { users: { total: number; active: number; verified: number; staff: number } };

export function OverviewPage() {
  const { can, session } = useAuth();
  const allowed = can('users:read');
  const q = useQuery({ queryKey: ['overview'], queryFn: () => api<Overview>('/overview'), enabled: allowed });

  if (!allowed)
    return (
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Welcome, {session?.user.name}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Your role has no admin pages yet. Content tools arrive with the content CMS.</p>
      </div>
    );

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Overview</h1>
      {q.isError && <p role="alert" className="text-sm text-danger">Could not load overview.</p>}
      {q.isLoading && <p role="status" className="text-sm text-muted-foreground">Loading…</p>}
      {q.data && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {([['Users', q.data.users.total], ['Active', q.data.users.active], ['Email verified', q.data.users.verified], ['Staff', q.data.users.staff]] as const).map(([t, n]) => (
            <Card key={t}><h2 className="text-sm text-muted-foreground">{t}</h2><p className="mt-1 text-3xl font-semibold">{n}</p></Card>
          ))}
        </div>
      )}
    </div>
  );
}
