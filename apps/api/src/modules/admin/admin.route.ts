import type { Request, Response } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { loginSchema } from '@interviewforge/validation';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { rateLimit } from '../../middleware/rate-limit';
import { validateBody } from '../../middleware/validate';
import { env } from '../../config/env';
import * as auth from '../auth/auth.service';
import { ADMIN_SESSION_COOKIE, destroySession } from '../auth/session';
import * as svc from './admin.service';

export const adminRouter = Router();

const cookie = { httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'strict', path: '/' } as const;

adminRouter.post(
  '/auth/login',
  rateLimit('admin-login-ip', 20, 900),
  rateLimit('admin-login-email', 8, 900, (r) => String(r.body?.email ?? '').toLowerCase()),
  validateBody(loginSchema),
  async (req: Request, res: Response) => {
    const { sessionId, csrf, user } = await auth.login(req.body, 'admin', { ip: req.ip, userAgent: req.header('user-agent') });
    res.cookie(ADMIN_SESSION_COOKIE, sessionId, { ...cookie, maxAge: env.ADMIN_SESSION_TTL_SECONDS * 1000 });
    res.json({ data: { user, csrfToken: csrf } });
  },
);

adminRouter.post('/auth/logout', requireAuth, async (req, res) => {
  await destroySession(req.session!.id, req.session!.userId);
  res.clearCookie(ADMIN_SESSION_COOKIE, cookie);
  res.status(204).end();
});

adminRouter.get('/auth/me', requireAuth, async (req, res) => {
  res.json({ data: { user: await auth.me(req.session!.userId), permissions: req.session!.permissions, csrfToken: (req as unknown as { csrf: string }).csrf } });
});

adminRouter.get('/overview', requireAuth, requirePermission('users:read'), async (_req, res) => {
  res.json({ data: await svc.overview() });
});

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
});

adminRouter.get('/users', requireAuth, requirePermission('users:read'), async (req, res) => {
  const p = listQuery.parse(req.query);
  const { items, total } = await svc.listUsers(p);
  res.json({ data: items, meta: { page: p.page, pageSize: p.pageSize, total } });
});
