import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { Role } from '@interviewforge/shared';
import { env } from '../../config/env';
import { redis } from '../../lib/redis';

export const SESSION_COOKIE = 'if_sid';
// Separate cookie for the CRM: localhost cookies ignore ports, so web and crm would otherwise share a session.
export const ADMIN_SESSION_COOKIE = 'if_admin_sid';

export type SessionKind = 'user' | 'admin';
const lifetimes = (k: SessionKind) =>
  k === 'admin' ? { idle: env.ADMIN_SESSION_TTL_SECONDS, max: env.ADMIN_SESSION_MAX_SECONDS } : { idle: env.SESSION_TTL_SECONDS, max: env.SESSION_MAX_SECONDS };

export type SessionData = {
  userId: string;
  roles: Role[];
  permissions: string[];
  csrf: string;
  createdAt: number;
  kind: SessionKind;
};

const key = (id: string) => `sess:${id}`;
const userKey = (userId: string) => `user_sessions:${userId}`;

export async function createSession(userId: string, roles: Role[], permissions: string[], kind: SessionKind = 'user') {
  const { idle, max } = lifetimes(kind);
  const id = randomBytes(32).toString('base64url');
  const data: SessionData = { userId, roles, permissions, csrf: randomBytes(24).toString('base64url'), createdAt: Date.now(), kind };
  await redis
    .multi()
    .set(key(id), JSON.stringify(data), 'EX', idle)
    .sadd(userKey(userId), id)
    .expire(userKey(userId), Math.max(max, env.SESSION_MAX_SECONDS))
    .exec();
  return { id, data };
}

export async function getSession(id: string, kind: SessionKind): Promise<SessionData | null> {
  const raw = await redis.get(key(id));
  if (!raw) return null;
  const data = JSON.parse(raw) as SessionData;
  if (data.kind !== kind) return null; // a user session id must never authenticate admin routes, or vice versa
  const { idle, max } = lifetimes(kind);
  const remainingMax = Math.floor((data.createdAt + max * 1000 - Date.now()) / 1000);
  if (remainingMax <= 0) {
    await destroySession(id, data.userId);
    return null;
  }
  await redis.expire(key(id), Math.min(idle, remainingMax)); // sliding idle window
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
