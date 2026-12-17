import type { CookieOptions, Request, Response } from 'express';
import { env } from '../../config/env';
import * as svc from './auth.service';
import { listDevices, deviceHandle, revokeByToken, revokeDevice, revokeOtherDevices, REFRESH_COOKIE, refreshCookiePath } from './token';
import { notFound, unauthorized } from '../../lib/errors';

const cookieOpts = (path: string): CookieOptions => ({ httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'strict', path });
const userCookie = cookieOpts(refreshCookiePath('user'));
const client = (req: Request) => ({ ip: req.ip, userAgent: req.header('user-agent') });

export const register = async (req: Request, res: Response) => {
  await svc.register(req.body);
  res.status(202).json({ data: { message: 'If the email can be registered, a verification link has been sent.' } });
};

/** Sets the rotated refresh cookie and returns the body shared by login and refresh. */
export const sendTokens = (res: Response, cookie: string, path: string, t: Awaited<ReturnType<typeof svc.login>>) => {
  res.cookie(cookie, t.refreshToken, { ...cookieOpts(path), maxAge: t.refreshSeconds * 1000 });
  res.json({ data: { user: t.user, permissions: t.permissions, accessToken: t.accessToken } });
};

export const login = async (req: Request, res: Response) => {
  sendTokens(res, REFRESH_COOKIE, userCookie.path!, await svc.login(req.body, 'user', client(req)));
};

export const refresh = async (req: Request, res: Response) => {
  const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
  if (!token) throw unauthorized();
  sendTokens(res, REFRESH_COOKIE, userCookie.path!, await svc.refresh(token, 'user', client(req)));
};

export const logout = async (req: Request, res: Response) => {
  const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
  if (token) await revokeByToken(token, 'user');
  res.clearCookie(REFRESH_COOKIE, userCookie);
  res.status(204).end();
};

export const me = async (req: Request, res: Response) => {
  res.json({ data: { user: await svc.me(req.auth!.userId) } });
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
  res.json({ data: await listDevices(req.auth!.userId, 'user', req.auth!.family) });
};

export const revokeSession = async (req: Request, res: Response) => {
  const handle = String(req.params.handle);
  if (handle === deviceHandle(req.auth!.family)) {
    return void res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Use logout to end the current session', requestId: req.id } });
  }
  if (!(await revokeDevice(req.auth!.userId, 'user', handle))) throw notFound('Session not found');
  res.status(204).end();
};

export const revokeOthers = async (req: Request, res: Response) => {
  res.json({ data: { revoked: await revokeOtherDevices(req.auth!.userId, 'user', req.auth!.family) } });
};
