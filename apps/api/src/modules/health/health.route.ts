import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { redis } from '../../lib/redis';

export const healthRouter = Router();

healthRouter.get('/live', (_req, res) => void res.json({ status: 'ok' }));

healthRouter.get('/ready', async (_req, res) => {
  const [db, cache] = await Promise.allSettled([prisma.$queryRaw`SELECT 1`, redis.ping()]);
  const ok = db.status === 'fulfilled' && cache.status === 'fulfilled';
  res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'unavailable', db: db.status === 'fulfilled', redis: cache.status === 'fulfilled' });
});
