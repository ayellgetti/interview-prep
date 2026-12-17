import { Button, ThemeToggle } from '@interviewforge/ui';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/auth';

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const link = ({ isActive }: { isActive: boolean }) => `text-sm ${isActive ? 'font-semibold' : 'text-muted-foreground hover:text-foreground'}`;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-border">
        <nav aria-label="Main" className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <Link to="/" className="font-semibold tracking-tight">InterviewForge</Link>
          <div className="flex items-center gap-4">
            <NavLink to="/" end className={link}>Home</NavLink>
            {user ? (
              <>
                <NavLink to="/dashboard" className={link}>Dashboard</NavLink>
                <NavLink to="/profile" className={link}>Profile</NavLink>
                <Button variant="outline" size="sm" onClick={async () => { await logout(); navigate('/'); }}>Log out</Button>
              </>
            ) : (
              <>
                <NavLink to="/login" className={link}>Login</NavLink>
                <Button asChild size="sm"><Link to="/register">Register</Link></Button>
              </>
            )}
            <ThemeToggle />
          </div>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10"><Outlet /></main>
      <footer className="border-t border-border py-6 text-center text-sm text-muted-foreground">
        Learn the concepts. Practice the problems. Understand the architecture. Master the interview.
      </footer>
    </div>
  );
}
