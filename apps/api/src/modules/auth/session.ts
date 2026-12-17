import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { Role } from '@interviewforge/shared';
import { env } from '../../config/env';
import { redis } from '../../lib/redis';

export const SESSION_COOKIE = 'if_sid';

export type SessionData = {
  userId: string;
  roles: Role[];
  permissions: string[];
  csrf: string;
  createdAt: number;
};

const key = (id: string) => `sess:${id}`;
const userKey = (userId: string) => `user_sessions:${userId}`;

export async function createSession(userId: string, roles: Role[], permissions: string[]) {
  const id = randomBytes(32).toString('base64url');
  const data: SessionData = { userId, roles, permissions, csrf: randomBytes(24).toString('base64url'), createdAt: Date.now() };
  await redis
    .multi()
    .set(key(id), JSON.stringify(data), 'EX', env.SESSION_TTL_SECONDS)
    .sadd(userKey(userId), id)
    .expire(userKey(userId), env.SESSION_MAX_SECONDS)
    .exec();
  return { id, data };
}

export async function getSession(id: string): Promise<SessionData | null> {
  const raw = await redis.get(key(id));
  if (!raw) return null;
  const data = JSON.parse(raw) as SessionData;
  const remainingMax = Math.floor((data.createdAt + env.SESSION_MAX_SECONDS * 1000 - Date.now()) / 1000);
  if (remainingMax <= 0) {
    await destroySession(id, data.userId);
    return null;
  }
  await redis.expire(key(id), Math.min(env.SESSION_TTL_SECONDS, remainingMax)); // sliding idle window
  return data;
}

export async function destroySession(id: string, userId: string) {
  await redis.multi().del(key(id)).srem(userKey(userId), id).exec();
}

export async function destroyAllSessions(userId: string, exceptId?: string) {
  const ids = await redis.smembers(userKey(userId));
  const p = redis.multi();
  for (const id of ids) if (id !== exceptId) p.del(key(id)).srem(userKey(userId), id);
  await p.exec();
}

export function csrfMatches(expected: string, given: string | undefined): boolean {
  if (!given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}
