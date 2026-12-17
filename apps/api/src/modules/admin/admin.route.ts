import type { Request, Response } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { loginSchema } from '@interviewforge/validation';
import { requireAuth, requirePermission, requireXhr } from '../../middleware/auth';
import { rateLimit } from '../../middleware/rate-limit';
import { validateBody } from '../../middleware/validate';
import { env } from '../../config/env';
import * as auth from '../auth/auth.service';
import { sendTokens } from '../auth/auth.controller';
import { unauthorized } from '../../lib/errors';
import { ADMIN_REFRESH_COOKIE, refreshCookiePath, revokeByToken } from '../auth/token';
import * as svc from './admin.service';

export const adminRouter = Router();

const path = refreshCookiePath('admin');
const cookie = { httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'strict', path } as const;
const client = (req: Request) => ({ ip: req.ip, userAgent: req.header('user-agent') });
const send = (res: Response, t: Awaited<ReturnType<typeof auth.login>>) => sendTokens(res, ADMIN_REFRESH_COOKIE, path, t);

adminRouter.post(
  '/auth/login',
  rateLimit('admin-login-ip', 20, 900),
  rateLimit('admin-login-email', 8, 900, (r) => String(r.body?.email ?? '').toLowerCase()),
  validateBody(loginSchema),
  async (req: Request, res: Response) => send(res, await auth.login(req.body, 'admin', client(req))),
);

adminRouter.post('/auth/refresh', requireXhr, rateLimit('admin-refresh', 120, 900), async (req: Request, res: Response) => {
  const token = req.cookies?.[ADMIN_REFRESH_COOKIE] as string | undefined;
  if (!token) throw unauthorized();
  send(res, await auth.refresh(token, 'admin', client(req)));
});

adminRouter.post('/auth/logout', requireXhr, async (req, res) => {
  const token = req.cookies?.[ADMIN_REFRESH_COOKIE] as string | undefined;
  if (token) await revokeByToken(token, 'admin');
  res.clearCookie(ADMIN_REFRESH_COOKIE, cookie);
  res.status(204).end();
});

adminRouter.get('/auth/me', requireAuth, async (req, res) => {
  res.json({ data: { user: await auth.me(req.auth!.userId), permissions: req.auth!.permissions } });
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
