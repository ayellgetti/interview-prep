import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { setAccessToken } from './lib/api';
import { mockFetch, renderApp } from './test-utils';

const unauth = { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } } };
const staff = { id: '1', email: 'a@b.co', name: 'Ada', roles: ['ADMIN'] };
const meFor = (permissions: string[]) => ({ body: { data: { user: staff, permissions, accessToken: 't' } } });
const users = { body: { data: [{ id: 'u1', email: 'x@y.co', name: 'Xavier', status: 'ACTIVE', emailVerified: true, createdAt: '2026-01-01T00:00:00Z', roles: ['FREE_USER'] }], meta: { page: 1, pageSize: 20, total: 41 } } };

afterEach(() => { vi.unstubAllGlobals(); setAccessToken(null); });

describe('crm', () => {
  it('redirects to login when signed out', async () => {
    mockFetch(() => unauth);
    renderApp(<App />, '/users');
    expect(await screen.findByRole('heading', { name: 'Staff sign in' })).toBeInTheDocument();
  });

  it('shows the server error for non-staff credentials', async () => {
    mockFetch((url) => url.endsWith('/auth/login') ? { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'Invalid email or password' } } } : unauth);
    renderApp(<App />, '/login');
    await userEvent.type(await screen.findByLabelText('Email'), 'a@b.co');
    await userEvent.type(screen.getByLabelText('Password'), 'whatever-pass');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Invalid email or password')).toBeInTheDocument();
  });

  it('shows nav and overview counts for users:read', async () => {
    mockFetch((url) => url.endsWith('/overview') ? { body: { data: { users: { total: 41, active: 40, verified: 30, staff: 2 } } } } : meFor(['users:read']));
    renderApp(<App />, '/');
    const nav = await screen.findByRole('navigation', { name: 'Admin' });
    expect(within(nav).getByRole('link', { name: /Users/ })).toBeInTheDocument();
    expect(await screen.findByText('41')).toBeInTheDocument();
  });

  it('hides admin pages from a role without users:read', async () => {
    const calls = mockFetch(() => meFor(['content:read']));
    renderApp(<App />, '/users');
    expect(await screen.findByRole('heading', { name: /Welcome, Ada/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Users/ })).not.toBeInTheDocument();
    expect(calls.some((c) => c.url.includes('/users') || c.url.includes('/overview'))).toBe(false);
  });

  it('lists users, paginates and searches', async () => {
    const calls = mockFetch((url) => url.includes('/users') ? users : meFor(['users:read']));
    renderApp(<App />, '/users');
    expect(await screen.findByText('Xavier')).toBeInTheDocument();
    expect(screen.getByText(/41 users · page 1 of 3/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(calls.some((c) => c.url.includes('page=2'))).toBe(true));
    await userEvent.type(screen.getByLabelText('Search users'), 'xa');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(calls.some((c) => c.url.includes('q=xa') && c.url.includes('page=1'))).toBe(true));
  });
});
