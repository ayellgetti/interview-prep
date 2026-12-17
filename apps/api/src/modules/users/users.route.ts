import { Router } from 'express';
import { updateProfileSchema } from '@interviewforge/validation';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import * as svc from './users.service';

export const usersRouter = Router();

// Only ever the caller's own record: the id comes from the session, never from the request.
usersRouter.get('/me', requireAuth, async (req, res) => {
  res.json({ data: await svc.getProfile(req.session!.userId) });
});

usersRouter.patch('/me', requireAuth, validateBody(updateProfileSchema), async (req, res) => {
  res.json({ data: await svc.updateProfile(req.session!.userId, req.body) });
});
