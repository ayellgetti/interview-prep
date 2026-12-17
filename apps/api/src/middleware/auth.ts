import type { RequestHandler } from 'express';
import { env } from '../config/env';
import { forbidden, unauthorized } from '../lib/errors';
import { ADMIN_SESSION_COOKIE, csrfMatches, getSession, SESSION_COOKIE } from '../modules/auth/session';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

// Reject cross-site mutating requests. Browsers always send Origin on cross-origin POSTs.
export const originCheck: RequestHandler = (req, _res, next) => {
  if (SAFE.has(req.method)) return next();
  const origin = req.header('origin');
  if (origin && !env.CORS_ORIGINS.includes(origin)) return next(forbidden('Origin not allowed'));
  next();
};

export const loadSession: RequestHandler = async (req, _res, next) => {
  const kind = req.originalUrl.startsWith('/api/v1/admin') ? 'admin' : 'user';
  const sid = req.cookies?.[kind === 'admin' ? ADMIN_SESSION_COOKIE : SESSION_COOKIE] as string | undefined;
  if (!sid) return next();
  const s = await getSession(sid, kind);
  if (s) {
    req.session = { id: sid, userId: s.userId, roles: s.roles, permissions: s.permissions };
    (req as unknown as { csrf: string }).csrf = s.csrf;
  }
  next();
};

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.session) return next(unauthorized());
  if (!SAFE.has(req.method)) {
    const expected = (req as unknown as { csrf: string }).csrf;
    if (!csrfMatches(expected, req.header('x-csrf-token'))) return next(forbidden('Invalid CSRF token'));
  }
  next();
};

export const requirePermission = (perm: string): RequestHandler => (req, _res, next) => {
  if (!req.session) return next(unauthorized());
  if (!req.session.permissions.includes(perm)) return next(forbidden());
  next();
};
