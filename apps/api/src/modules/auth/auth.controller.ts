import type { CookieOptions, Request, Response } from 'express';
import { env } from '../../config/env';
import * as svc from './auth.service';
import { destroySession, listSessions, revokeOtherSessions, revokeSessionByHandle, SESSION_COOKIE, sessionHandle } from './session';
import { notFound } from '../../lib/errors';

const cookieOpts: CookieOptions = {
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: 'lax',
  path: '/',
  maxAge: env.SESSION_TTL_SECONDS * 1000,
};

export const register = async (req: Request, res: Response) => {
  await svc.register(req.body);
  res.status(202).json({ data: { message: 'If the email can be registered, a verification link has been sent.' } });
};

export const login = async (req: Request, res: Response) => {
  const { sessionId, csrf, user } = await svc.login(req.body, 'user', { ip: req.ip, userAgent: req.header('user-agent') });
  res.cookie(SESSION_COOKIE, sessionId, cookieOpts);
  res.json({ data: { user, csrfToken: csrf } });
};

export const logout = async (req: Request, res: Response) => {
  if (req.session) await destroySession(req.session.id, req.session.userId);
  res.clearCookie(SESSION_COOKIE, { ...cookieOpts, maxAge: undefined });
  res.status(204).end();
};

export const me = async (req: Request, res: Response) => {
  const user = await svc.me(req.session!.userId);
  res.json({ data: { user, csrfToken: (req as unknown as { csrf: string }).csrf } });
};

export const verifyEmail = async (req: Request, res: Response) => {
  await svc.verifyEmail(req.body.token);
  res.json({ data: { verified: true } });
};

export const forgotPassword = async (req: Request, res: Response) => {
  await svc.forgotPassword(req.body.email);
  res.status(202).json({ data: { message: 'If the account exists, a reset link has been sent.' } });
};

export const resetPassword = async (req: Request, res: Response) => {
  await svc.resetPassword(req.body.token, req.body.password);
  res.json({ data: { reset: true } });
};

export const sessions = async (req: Request, res: Response) => {
  res.json({ data: await listSessions(req.session!.userId, 'user', req.session!.id) });
};

export const revokeSession = async (req: Request, res: Response) => {
  const handle = String(req.params.handle);
  if (handle === sessionHandle(req.session!.id)) {
    return void res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Use logout to end the current session', requestId: req.id } });
  }
  if (!(await revokeSessionByHandle(req.session!.userId, 'user', handle))) throw notFound('Session not found');
  res.status(204).end();
};

export const revokeOthers = async (req: Request, res: Response) => {
  res.json({ data: { revoked: await revokeOtherSessions(req.session!.userId, 'user', req.session!.id) } });
};
