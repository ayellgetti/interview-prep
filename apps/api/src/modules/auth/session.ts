import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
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
  lastSeenAt: number;
  kind: SessionKind;
  ip?: string;
  userAgent?: string;
};

export type SessionClient = { ip?: string; userAgent?: string };

/** Public, non-secret identifier for a session. The session id itself is the credential and is never returned. */
export const sessionHandle = (sid: string) => createHash('sha256').update(sid).digest('hex').slice(0, 16);

const key = (id: string) => `sess:${id}`;
const userKey = (userId: string) => `user_sessions:${userId}`;

export async function createSession(userId: string, roles: Role[], permissions: string[], kind: SessionKind = 'user', client: SessionClient = {}) {
  const { idle, max } = lifetimes(kind);
  const id = randomBytes(32).toString('base64url');
  const data: SessionData = { userId, roles, permissions, csrf: randomBytes(24).toString('base64url'), createdAt: Date.now(), lastSeenAt: Date.now(), kind, ip: client.ip, userAgent: client.userAgent?.slice(0, 200) };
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
  const ttl = Math.min(idle, remainingMax);
  if (Date.now() - data.lastSeenAt > 60_000) {
    // Throttled so a busy session isn't rewritten on every request.
    data.lastSeenAt = Date.now();
    await redis.set(key(id), JSON.stringify(data), 'EX', ttl);
  } else {
    await redis.expire(key(id), ttl); // sliding idle window
  }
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

export type SessionInfo = { handle: string; current: boolean; createdAt: number; lastSeenAt: number; ip?: string; userAgent?: string };

/** Live sessions of one kind for a user. Prunes ids whose Redis key has expired. */
async function liveSessions(userId: string, kind: SessionKind) {
  const ids = await redis.smembers(userKey(userId));
  if (ids.length === 0) return [];
  const raws = await redis.mget(ids.map(key));
  const out: { id: string; data: SessionData }[] = [];
  const dead: string[] = [];
  raws.forEach((raw, i) => {
    const id = ids[i]!;
    if (!raw) return void dead.push(id);
    const data = JSON.parse(raw) as SessionData;
    if (data.kind === kind) out.push({ id, data });
  });
  if (dead.length) await redis.srem(userKey(userId), ...dead);
  return out;
}

export async function listSessions(userId: string, kind: SessionKind, currentSid: string): Promise<SessionInfo[]> {
  const live = await liveSessions(userId, kind);
  return live
    .map(({ id, data }) => ({ handle: sessionHandle(id), current: id === currentSid, createdAt: data.createdAt, lastSeenAt: data.lastSeenAt, ip: data.ip, userAgent: data.userAgent }))
    .sort((a, b) => b.lastSeenAt - a.lastSeenAt);
}

/** Revokes one of the caller's own sessions by handle. Returns false if no such session belongs to them. */
export async function revokeSessionByHandle(userId: string, kind: SessionKind, handle: string): Promise<boolean> {
  const hit = (await liveSessions(userId, kind)).find(({ id }) => sessionHandle(id) === handle);
  if (!hit) return false;
  await destroySession(hit.id, userId);
  return true;
}

export async function revokeOtherSessions(userId: string, kind: SessionKind, currentSid: string): Promise<number> {
  const others = (await liveSessions(userId, kind)).filter(({ id }) => id !== currentSid);
  for (const { id } of others) await destroySession(id, userId);
  return others.length;
}
