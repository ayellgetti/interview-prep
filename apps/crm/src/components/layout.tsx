import { Button, ThemeToggle } from '@interviewforge/ui';
import { LayoutDashboard, Users } from 'lucide-react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/auth';

export function AdminLayout() {
  const { session, loading, can, logout } = useAuth();
  const navigate = useNavigate();
  const loc = useLocation();
  if (loading) return <p role="status" className="p-6 text-muted-foreground">Loading…</p>;
  // UX guard only; every /admin API re-checks the access token and permission on the server.
  if (!session) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;

  const item = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2 rounded-md px-3 py-2 text-sm ${isActive ? 'bg-muted font-medium' : 'text-muted-foreground hover:bg-muted'}`;

  return (
    <div className="grid min-h-screen md:grid-cols-[14rem_1fr]">
      <aside className="border-b border-border bg-surface p-4 md:border-b-0 md:border-r">
        <p className="mb-4 font-semibold tracking-tight">InterviewForge <span className="text-xs text-muted-foreground">Admin</span></p>
        <nav aria-label="Admin" className="flex gap-1 md:flex-col">
          {can('users:read') && <NavLink to="/" end className={item}><LayoutDashboard size={16} />Overview</NavLink>}
          {can('users:read') && <NavLink to="/users" className={item}><Users size={16} />Users</NavLink>}
        </nav>
      </aside>
      <div className="flex flex-col">
        <header className="flex h-14 items-center justify-end gap-3 border-b border-border px-4">
          <span className="text-sm text-muted-foreground">{session.user.name} · {session.user.roles.join(', ')}</span>
          <ThemeToggle />
          <Button variant="outline" size="sm" onClick={async () => { await logout(); navigate('/login'); }}>Log out</Button>
        </header>
        <main className="flex-1 p-6"><Outlet /></main>
      </div>
    </div>
  );
}
