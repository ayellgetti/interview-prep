import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { api, setCsrf } from './lib/api';
import { mockFetch, renderApp } from './test-utils';

const unauth = { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } } };
const user = { id: '1', email: 'a@b.co', name: 'Ada', emailVerified: true, roles: ['FREE_USER'] };

afterEach(() => { vi.unstubAllGlobals(); setCsrf(null); });

describe('routing and guards', () => {
  it('redirects /dashboard to login when signed out', async () => {
    mockFetch(() => unauth);
    renderApp(<App />, '/dashboard');
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('shows the dashboard when signed in', async () => {
    mockFetch(() => ({ body: { data: { user, csrfToken: 't' } } }));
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
    mockFetch((url) => url.endsWith('/auth/login') ? { body: { data: { user, csrfToken: 'tok' } } } : unauth);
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
  it('sends the CSRF header on mutations only', async () => {
    const calls = mockFetch(() => ({ body: { data: {} } }));
    setCsrf('abc');
    await api('/x');
    await api('/x', { method: 'POST', body: { a: 1 } });
    const hdr = (i: number) => (calls[i]?.init?.headers as Record<string, string>)['X-CSRF-Token'];
    expect(hdr(0)).toBeUndefined();
    expect(hdr(1)).toBe('abc');
  });
});
