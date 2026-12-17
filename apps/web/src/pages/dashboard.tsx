import { Card } from '@interviewforge/ui';
import { useAuth } from '../auth/auth';

// Each tile is a real empty state. Data and actions arrive with the phases that build them (roadmaps P3, practice P4, mocks P6).
const tiles = [
  ['Learning roadmap', 'No roadmap yet. Personalized roadmaps arrive in a later release.'],
  ['Questions completed', '0 — the question bank is coming in the next phase.'],
  ['Coding problems solved', '0 — the coding playground is coming soon.'],
  ['Mock interviews', 'No interviews taken yet.'],
  ['Study streak', '0 days'],
  ['Revision tasks', 'Nothing due.'],
] as const;

export function DashboardPage() {
  const { user } = useAuth();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Welcome, {user?.name}</h1>
        <p className="text-sm text-muted-foreground">Your preparation overview.</p>
      </div>
      {user && !user.emailVerified && (
        <p role="status" className="rounded-md border border-border bg-muted px-4 py-3 text-sm">Please verify your email — check your inbox for the link.</p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map(([t, d]) => (
          <Card key={t}>
            <h2 className="text-sm font-medium text-muted-foreground">{t}</h2>
            <p className="mt-2 text-sm">{d}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
