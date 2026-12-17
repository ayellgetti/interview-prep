import type { Request, RequestHandler } from 'express';
import { tooMany } from '../lib/errors';
import { redis } from '../lib/redis';

// Fixed-window counter in Redis. Fails closed on Redis errors (Express 5 forwards the rejection).
export const rateLimit = (name: string, max: number, windowSec: number, keyFn?: (r: Request) => string): RequestHandler =>
  async (req, res, next) => {
    const k = `rl:${name}:${keyFn ? keyFn(req) : req.ip}`;
    const n = await redis.incr(k);
    if (n === 1) await redis.expire(k, windowSec);
    if (n > max) {
      res.setHeader('Retry-After', String(windowSec));
      return next(tooMany());
    }
    next();
  };
