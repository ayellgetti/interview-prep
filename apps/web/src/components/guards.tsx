import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/auth';

export function RequireAuth() {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <p role="status" className="text-muted-foreground">Loading…</p>;
  // UX guard only; every API route re-checks the access token on the server.
  return user ? <Outlet /> : <Navigate to="/login" replace state={{ from: loc.pathname }} />;
}
