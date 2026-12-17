import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { api, setAccessToken } from './lib/api';
import { mockFetch, renderApp } from './test-utils';

const unauth = { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } } };
const user = { id: '1', email: 'a@b.co', name: 'Ada', emailVerified: true, roles: ['FREE_USER'] };

afterEach(() => { vi.unstubAllGlobals(); setAccessToken(null); });

describe('routing and guards', () => {
  it('redirects /dashboard to login when signed out', async () => {
    mockFetch(() => unauth);
    renderApp(<App />, '/dashboard');
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('shows the dashboard when signed in', async () => {
    mockFetch(() => ({ body: { data: { user, accessToken: 't' } } }));
    renderApp(<App />, '/dashboard');
    expect(await screen.findByRole('heading', { name: /Welcome, Ada/ })).toBeInTheDocument();
  });
});

describe('login form', () => {
  it('validates before calling the API', async () => {
    const calls = mockFetch(() => unauth);
    renderApp(<App />, '/login');
    await userEvent.click(await screen.findByRole('button', { name: 'Log in' }));
    expect(await screen.findAllByRole('alert')).not.toHaveLength(0);
    expect(calls.some((c) => c.url.endsWith('/auth/login'))).toBe(false);
  });

  it('shows the server error on bad credentials', async () => {
    mockFetch((url) => url.endsWith('/auth/login') ? { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'Invalid email or password' } } } : unauth);
    renderApp(<App />, '/login');
    await userEvent.type(await screen.findByLabelText('Email'), 'a@b.co');
    await userEvent.type(screen.getByLabelText('Password'), 'whatever-pass');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Invalid email or password')).toBeInTheDocument();
  });

  it('logs in and lands on the dashboard', async () => {
    mockFetch((url) => url.endsWith('/auth/login') ? { body: { data: { user, accessToken: 'tok' } } } : unauth);
    renderApp(<App />, '/login');
    await userEvent.type(await screen.findByLabelText('Email'), 'a@b.co');
    await userEvent.type(screen.getByLabelText('Password'), 'whatever-pass');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: /Welcome, Ada/ })).toBeInTheDocument());
  });
});

describe('register form', () => {
  it('rejects short passwords client-side', async () => {
    const calls = mockFetch(() => unauth);
    renderApp(<App />, '/register');
    await userEvent.type(await screen.findByLabelText('Name'), 'Ada');
    await userEvent.type(screen.getByLabelText('Email'), 'a@b.co');
    await userEvent.type(screen.getByLabelText('Password'), 'short');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('At least 10 characters')).toBeInTheDocument();
    expect(calls.some((c) => c.url.endsWith('/auth/register'))).toBe(false);
  });
});

describe('api client', () => {
  const hdr = (c: { init?: RequestInit }, k: string) => (c.init?.headers as Record<string, string>)[k];

  it('sends the access token as a Bearer header once it has one', async () => {
    const calls = mockFetch(() => ({ body: { data: {} } }));
    await api('/x');
    setAccessToken('abc');
    await api('/x', { method: 'POST', body: { a: 1 } });
    expect(hdr(calls[0]!, 'Authorization')).toBeUndefined();
    expect(hdr(calls[1]!, 'Authorization')).toBe('Bearer abc');
    expect(hdr(calls[1]!, 'X-Requested-With')).toBe('interviewforge');
  });

  it('refreshes once on 401 and retries with the new token', async () => {
    let first = true;
    const calls = mockFetch((url) => {
      if (url.endsWith('/auth/refresh')) return { body: { data: { accessToken: 'new' } } };
      if (first) { first = false; return unauth; }
      return { body: { data: { ok: true } } };
    });
    setAccessToken('old');
    expect(await api('/x')).toEqual({ ok: true });
    expect(calls.map((c) => c.url.split('/').pop())).toEqual(['x', 'refresh', 'x']);
    expect(hdr(calls[2]!, 'Authorization')).toBe('Bearer new');
  });

  it('gives up with the original 401 when refresh fails', async () => {
    const calls = mockFetch(() => unauth);
    await expect(api('/x')).rejects.toMatchObject({ status: 401 });
    expect(calls).toHaveLength(2);
  });
});

describe('profile page', () => {
  const profile = { id: '1', email: 'a@b.co', emailVerified: true, name: 'Ada', targetRole: null, interviewDate: null, timezone: 'UTC' };
  const sessions = [
    { handle: 'h1', current: true, lastSeenAt: Date.now(), createdAt: Date.now(), ip: '1.1.1.1', userAgent: 'Laptop' },
    { handle: 'h2', current: false, lastSeenAt: Date.now(), createdAt: Date.now(), ip: '2.2.2.2', userAgent: 'Phone' },
  ];
  const route = (extra?: (url: string, init?: RequestInit) => { status?: number; body?: unknown } | undefined) => (url: string, init?: RequestInit) =>
    extra?.(url, init) ?? (url.endsWith('/auth/refresh') ? { body: { data: { user, accessToken: 't' } } } : url.endsWith('/users/me') ? { body: { data: profile } } : url.endsWith('/auth/sessions') ? { body: { data: sessions } } : { status: 204 });

  it('saves changed profile fields, sending empty optional fields as null', async () => {
    const calls = mockFetch(route((url, init) => (url.endsWith('/users/me') && init?.method === 'PATCH' ? { body: { data: { ...profile, targetRole: 'SRE' } } } : undefined)));
    renderApp(<App />, '/profile');
    const role = await screen.findByLabelText('Target role');
    await userEvent.type(role, 'SRE');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    const patch = calls.find((c) => c.init?.method === 'PATCH')!;
    expect(JSON.parse(patch.init!.body as string)).toEqual({ name: 'Ada', targetRole: 'SRE', interviewDate: null, timezone: 'UTC' });
  });

  it('blocks an empty name client-side', async () => {
    const calls = mockFetch(route());
    renderApp(<App />, '/profile');
    const name = await screen.findByLabelText('Name');
    await userEvent.clear(name);
    await userEvent.type(screen.getByLabelText('Target role'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Name is required')).toBeInTheDocument();
    expect(calls.some((c) => c.init?.method === 'PATCH')).toBe(false);
  });

  it('lists sessions and signs out another device', async () => {
    const calls = mockFetch(route());
    renderApp(<App />, '/profile');
    expect(await screen.findByText('This device')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sign out Phone' }));
    await waitFor(() => expect(calls.some((c) => c.init?.method === 'DELETE' && c.url.endsWith('/auth/sessions/h2'))).toBe(true));
    expect(screen.queryByRole('button', { name: 'Sign out Laptop' })).not.toBeInTheDocument(); // current device has no sign-out button
  });

  it('signs out all other devices', async () => {
    const calls = mockFetch(route());
    renderApp(<App />, '/profile');
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out other devices' }));
    await waitFor(() => expect(calls.some((c) => c.init?.method === 'DELETE' && c.url.endsWith('/auth/sessions'))).toBe(true));
  });
});
