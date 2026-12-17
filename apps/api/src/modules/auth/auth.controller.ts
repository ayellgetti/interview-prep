import type { CookieOptions, Request, Response } from 'express';
import { env } from '../../config/env';
import * as svc from './auth.service';
import { destroySession, SESSION_COOKIE } from './session';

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
  const { sessionId, csrf, user } = await svc.login(req.body);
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
