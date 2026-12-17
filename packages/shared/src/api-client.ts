import type { ApiErrorBody } from '@interviewforge/types';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

/** Fetch wrapper for the JSON API: unwraps `{data}`, throws ApiError, attaches the CSRF header to mutations. */
export function createApiClient(base: string) {
  let csrfToken: string | null = null;

  async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const method = init.method ?? 'GET';
    const headers: Record<string, string> = {};
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET' && csrfToken) headers['X-CSRF-Token'] = csrfToken;

    const res = await fetch(`${base}${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    if (res.status === 204) return undefined as T;
    const json = (await res.json().catch(() => null)) as { data?: T; error?: ApiErrorBody['error'] } | null;
    if (!res.ok) throw new ApiError(res.status, json?.error?.code ?? 'UNKNOWN', json?.error?.message ?? 'Request failed', json?.error?.details);
    return json?.data as T;
  }

  /** Same as `api` but returns the whole body (for lists that carry `meta`). */
  async function apiRaw<T>(path: string): Promise<T> {
    const res = await fetch(`${base}${path}`, { credentials: 'same-origin' });
    const json = (await res.json().catch(() => null)) as (T & { error?: ApiErrorBody['error'] }) | null;
    if (!res.ok) throw new ApiError(res.status, json?.error?.code ?? 'UNKNOWN', json?.error?.message ?? 'Request failed', json?.error?.details);
    return json as T;
  }

  return { api, apiRaw, setCsrf: (t: string | null) => { csrfToken = t; } };
}
