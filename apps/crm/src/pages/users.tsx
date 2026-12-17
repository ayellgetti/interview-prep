import { Button, Input } from '@interviewforge/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth/auth';
import { apiRaw } from '../lib/api';

type Row = { id: string; email: string; name: string; status: string; emailVerified: boolean; createdAt: string; roles: string[] };
type Page = { data: Row[]; meta: { page: number; pageSize: number; total: number } };
const PAGE_SIZE = 20;

export function UsersPage() {
  const { can } = useAuth();
  const [page, setPage] = useState(1);
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const query = useQuery({
    queryKey: ['users', page, q],
    queryFn: () => apiRaw<Page>(`/users?page=${page}&pageSize=${PAGE_SIZE}${q ? `&q=${encodeURIComponent(q)}` : ''}`),
    enabled: can('users:read'),
    placeholderData: (prev) => prev,
  });
  if (!can('users:read')) return <Navigate to="/" replace />;

  const total = query.data?.meta.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Users</h1>
      <form role="search" className="flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); setPage(1); setQ(input.trim()); }}>
        <Input aria-label="Search users" placeholder="Search by name or email" value={input} onChange={(e) => setInput(e.target.value)} />
        <Button type="submit" variant="outline">Search</Button>
      </form>
      {query.isError && <p role="alert" className="text-sm text-danger">Could not load users.</p>}
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted text-muted-foreground">
            <tr>{['Name', 'Email', 'Roles', 'Status', 'Verified', 'Joined'].map((h) => <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {query.data?.data.map((u) => (
              <tr key={u.id} className="border-t border-border">
                <td className="px-3 py-2">{u.name}</td>
                <td className="px-3 py-2">{u.email}</td>
                <td className="px-3 py-2">{u.roles.join(', ')}</td>
                <td className="px-3 py-2">{u.status}</td>
                <td className="px-3 py-2">{u.emailVerified ? 'Yes' : 'No'}</td>
                <td className="px-3 py-2">{new Date(u.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
            {query.data?.data.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">No users found.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{total} users · page {page} of {pages}</span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      </div>
    </div>
  );
}
