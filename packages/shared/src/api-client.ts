import type { ApiErrorBody } from '@interviewforge/types';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

type Init = { method?: string; body?: unknown };

/**
 * Fetch wrapper for the JSON API: unwraps `{data}`, throws ApiError.
 * Keeps the short-lived access JWT in memory (never localStorage) and sends it as a Bearer token.
 * On a 401 it refreshes once via the HttpOnly refresh cookie and retries. Login/refresh responses carry `accessToken`, which is captured here.
 */
export function createApiClient(base: string) {
  let accessToken: string | null = null;
  let inflight: Promise<unknown> | null = null;

  const capture = (data: unknown) => {
    const t = (data as { accessToken?: unknown } | null)?.accessToken;
    if (typeof t === 'string') accessToken = t;
  };

  async function call(path: string, init: Init) {
    const headers: Record<string, string> = { 'X-Requested-With': 'interviewforge' }; // required by the cookie endpoints (refresh, logout)
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    return fetch(`${base}${path}`, {
      method: init.method ?? 'GET',
      headers,
      credentials: 'same-origin',
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  }

  /** Exchanges the refresh cookie for a new access token. Returns the login-shaped body, or null when signed out. Concurrent calls share one request. */
  function refreshSession<T = unknown>(): Promise<T | null> {
    inflight ??= call('/auth/refresh', { method: 'POST' })
      .then(async (res) => {
        if (!res.ok) return (accessToken = null);
        const data = ((await res.json()) as { data: unknown }).data;
        capture(data);
        return data;
      })
      .finally(() => { inflight = null; });
    return inflight as Promise<T | null>;
  }

  async function request(path: string, init: Init) {
    let res = await call(path, init);
    if (res.status === 401 && !/^\/auth\/(login|refresh|logout)/.test(path) && (await refreshSession())) res = await call(path, init);
    const json = (await res.json().catch(() => null)) as { data?: unknown; error?: ApiErrorBody['error'] } | null;
    if (!res.ok) throw new ApiError(res.status, json?.error?.code ?? 'UNKNOWN', json?.error?.message ?? 'Request failed', json?.error?.details);
    capture(json?.data);
    return json;
  }

  async function api<T>(path: string, init: Init = {}): Promise<T> {
    const res = await request(path, init);
    return res?.data as T;
  }

  /** Same as `api` but returns the whole body (for lists that carry `meta`). */
  async function apiRaw<T>(path: string): Promise<T> {
    return (await request(path, {})) as T;
  }

  return { api, apiRaw, refreshSession, setAccessToken: (t: string | null) => { accessToken = t; } };
}
