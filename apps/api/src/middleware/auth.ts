import type { RequestHandler } from 'express';
import { env } from '../config/env';
import { forbidden, unauthorized } from '../lib/errors';
import { verifyAccess } from '../modules/auth/token';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

// Reject cross-site mutating requests. Browsers always send Origin on cross-origin POSTs.
export const originCheck: RequestHandler = (req, _res, next) => {
  if (SAFE.has(req.method)) return next();
  const origin = req.header('origin');
  if (origin && !env.CORS_ORIGINS.includes(origin)) return next(forbidden('Origin not allowed'));
  next();
};

/** Extra guard for the cookie-authenticated endpoints (refresh, logout): a cross-site form post cannot set this header. */
export const requireXhr: RequestHandler = (req, _res, next) =>
  req.header('x-requested-with') === 'interviewforge' ? next() : next(forbidden('Missing X-Requested-With header'));

export const loadAuth: RequestHandler = async (req, _res, next) => {
  const m = /^Bearer (.+)$/.exec(req.header('authorization') ?? '');
  if (!m) return next();
  const kind = req.originalUrl.startsWith('/api/v1/admin') ? 'admin' : 'user';
  const c = await verifyAccess(m[1]!, kind);
  if (c) req.auth = c;
  next();
};

export const requireAuth: RequestHandler = (req, _res, next) => (req.auth ? next() : next(unauthorized()));

export const requirePermission = (perm: string): RequestHandler => (req, _res, next) => {
  if (!req.auth) return next(unauthorized());
  if (!req.auth.permissions.includes(perm)) return next(forbidden());
  next();
};
