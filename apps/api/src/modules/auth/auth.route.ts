import { Router } from 'express';
import { forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema, verifyEmailSchema } from '@interviewforge/validation';
import { requireAuth, requireXhr } from '../../middleware/auth';
import { rateLimit } from '../../middleware/rate-limit';
import { validateBody } from '../../middleware/validate';
import * as c from './auth.controller';

export const authRouter = Router();

authRouter.post('/register', rateLimit('register', 10, 3600), validateBody(registerSchema), c.register);
authRouter.post(
  '/login',
  rateLimit('login-ip', 30, 900),
  rateLimit('login-email', 10, 900, (r) => String(r.body?.email ?? '').toLowerCase()),
  validateBody(loginSchema),
  c.login,
);
authRouter.post('/refresh', requireXhr, rateLimit('refresh', 120, 900), c.refresh);
authRouter.post('/logout', requireXhr, c.logout);
authRouter.get('/me', requireAuth, c.me);
authRouter.get('/sessions', requireAuth, c.sessions);
authRouter.delete('/sessions', requireAuth, c.revokeOthers);
authRouter.delete('/sessions/:handle', requireAuth, c.revokeSession);
authRouter.post('/verify-email', rateLimit('verify', 20, 3600), validateBody(verifyEmailSchema), c.verifyEmail);
authRouter.post('/forgot-password', rateLimit('forgot', 5, 3600), validateBody(forgotPasswordSchema), c.forgotPassword);
authRouter.post('/reset-password', rateLimit('reset', 10, 3600), validateBody(resetPasswordSchema), c.resetPassword);
