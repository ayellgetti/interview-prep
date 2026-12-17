import { createHash, randomBytes } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import type { Role } from '@interviewforge/shared';
import { env } from '../../config/env';
import { unauthorized } from '../../lib/errors';
import { redis } from '../../lib/redis';

// Separate cookies/paths: localhost cookies ignore ports, so web and crm would otherwise share a refresh token.
export const REFRESH_COOKIE = 'if_rt';
export const ADMIN_REFRESH_COOKIE = 'if_admin_rt';
export const refreshCookiePath = (k: Kind) => (k === 'admin' ? '/api/v1/admin/auth' : '/api/v1/auth');

export type Kind = 'user' | 'admin';
const ISS = 'interviewforge';
const GRACE_SECONDS = 10; // lets a second tab that sent the just-rotated cookie fail softly instead of tripping reuse detection
const key = new TextEncoder().encode(env.JWT_SECRET);
const ttl = (k: Kind) =>
  k === 'admin'
    ? { access: env.ADMIN_ACCESS_TOKEN_TTL_SECONDS, refresh: env.ADMIN_REFRESH_TOKEN_TTL_SECONDS, max: env.ADMIN_REFRESH_TOKEN_MAX_SECONDS }
    : { access: env.ACCESS_TOKEN_TTL_SECONDS, refresh: env.REFRESH_TOKEN_TTL_SECONDS, max: env.REFRESH_TOKEN_MAX_SECONDS };

export type AccessClaims = { userId: string; roles: Role[]; permissions: string[]; family: string };
export type Client = { ip?: string; userAgent?: string };

/** One Redis record per device (refresh-token family). It is the only server-side auth state. */
type Family = { userId: string; kind: Kind; jti: string; prevJti?: string; rotatedAt?: number; startedAt: number; lastUsedAt: number; ip?: string; userAgent?: string };

const famKey = (id: string) => `rtfam:${id}`;
const userKey = (userId: string) => `user_rts:${userId}`;
/** Public, non-secret identifier for a device. The family id never leaves the server except inside signed tokens. */
export const deviceHandle = (family: string) => createHash('sha256').update(family).digest('hex').slice(0, 16);

const sign = (claims: Record<string, unknown>, sub: string, kind: Kind, seconds: number) =>
  new SignJWT(claims).setProtectedHeader({ alg: 'HS256' }).setSubject(sub).setIssuer(ISS).setAudience(kind).setIssuedAt().setExpirationTime(`${seconds}s`).sign(key);

const verify = async (token: string, kind: Kind) => (await jwtVerify(token, key, { algorithms: ['HS256'], issuer: ISS, audience: kind })).payload;

export const signAccess = (c: AccessClaims, kind: Kind) => sign({ use: 'access', roles: c.roles, permissions: c.permissions, fam: c.family }, c.userId, kind, ttl(kind).access);

export async function verifyAccess(token: string, kind: Kind): Promise<AccessClaims | null> {
  try {
    const p = await verify(token, kind);
    if (p.use !== 'access' || typeof p.sub !== 'string' || typeof p.fam !== 'string') return null;
    return { userId: p.sub, roles: p.roles as Role[], permissions: p.permissions as string[], family: p.fam };
  } catch {
    return null;
  }
}

const remaining = (f: Family, kind: Kind) => Math.min(ttl(kind).refresh, Math.floor((f.startedAt + ttl(kind).max * 1000 - Date.now()) / 1000));

async function save(id: string, f: Family) {
  const seconds = remaining(f, f.kind);
  await redis.multi().set(famKey(id), JSON.stringify(f), 'EX', seconds).sadd(userKey(f.userId), id).expire(userKey(f.userId), ttl(f.kind).max).exec();
  return seconds;
}

/** Starts a new device family and returns its first refresh token. */
export async function issueRefresh(userId: string, kind: Kind, client: Client = {}) {
  const family = randomBytes(32).toString('base64url');
  const jti = randomBytes(16).toString('base64url');
  const f: Family = { userId, kind, jti, startedAt: Date.now(), lastUsedAt: Date.now(), ip: client.ip, userAgent: client.userAgent?.slice(0, 200) };
  const seconds = await save(family, f);
  return { family, token: await sign({ use: 'refresh', fam: family, jti }, userId, kind, seconds), seconds };
}

/** Rotates a refresh token. Reuse of an already-rotated token revokes the whole device family. */
export async function rotateRefresh(token: string, kind: Kind, client: Client = {}) {
  let p;
  try {
    p = await verify(token, kind);
  } catch {
    throw unauthorized();
  }
  if (p.use !== 'refresh') throw unauthorized(); // an access token must not mint new tokens
  const family = p.fam as string;
  const raw = await redis.get(famKey(family));
  const f = raw ? (JSON.parse(raw) as Family) : null;
  if (!f || f.userId !== p.sub || f.kind !== kind) throw unauthorized();
  if (f.jti !== p.jti) {
    const inGrace = f.prevJti === p.jti && f.rotatedAt && Date.now() - f.rotatedAt < GRACE_SECONDS * 1000;
    if (!inGrace) await revokeFamily(f.userId, family); // stale token replayed: assume theft
    throw unauthorized();
  }
  const next: Family = { ...f, prevJti: f.jti, jti: randomBytes(16).toString('base64url'), rotatedAt: Date.now(), lastUsedAt: Date.now(), ip: client.ip ?? f.ip, userAgent: client.userAgent?.slice(0, 200) ?? f.userAgent };
  const seconds = await save(family, next);
  if (seconds <= 0) throw unauthorized();
  return { userId: f.userId, family, token: await sign({ use: 'refresh', fam: family, jti: next.jti }, f.userId, kind, seconds), seconds };
}

/** Best-effort logout from the cookie alone; an expired or invalid token is already logged out. */
export async function revokeByToken(token: string, kind: Kind) {
  try {
    const p = await verify(token, kind);
    await revokeFamily(p.sub as string, p.fam as string);
  } catch {
    /* nothing to revoke */
  }
}

export const revokeFamily = (userId: string, family: string) => redis.multi().del(famKey(family)).srem(userKey(userId), family).exec();

export async function revokeAll(userId: string, exceptFamily?: string) {
  const ids = await redis.smembers(userKey(userId));
  const p = redis.multi();
  for (const id of ids) if (id !== exceptFamily) p.del(famKey(id)).srem(userKey(userId), id);
  await p.exec();
  return ids.filter((id) => id !== exceptFamily).length;
}

export type DeviceInfo = { handle: string; current: boolean; createdAt: number; lastSeenAt: number; ip?: string; userAgent?: string };

/** Live devices of one kind for a user. Prunes ids whose Redis key has expired. */
async function live(userId: string, kind: Kind) {
  const ids = await redis.smembers(userKey(userId));
  if (ids.length === 0) return [];
  const raws = await redis.mget(ids.map(famKey));
  const out: { id: string; f: Family }[] = [];
  const dead: string[] = [];
  raws.forEach((raw, i) => {
    const id = ids[i]!;
    if (!raw) return void dead.push(id);
    const f = JSON.parse(raw) as Family;
    if (f.kind === kind) out.push({ id, f });
  });
  if (dead.length) await redis.srem(userKey(userId), ...dead);
  return out;
}

export async function listDevices(userId: string, kind: Kind, currentFamily: string): Promise<DeviceInfo[]> {
  return (await live(userId, kind))
    .map(({ id, f }) => ({ handle: deviceHandle(id), current: id === currentFamily, createdAt: f.startedAt, lastSeenAt: f.lastUsedAt, ip: f.ip, userAgent: f.userAgent }))
    .sort((a, b) => b.lastSeenAt - a.lastSeenAt);
}

/** Revokes one of the caller's own devices by handle. Returns false if none matches. Its access token lives on until it expires. */
export async function revokeDevice(userId: string, kind: Kind, handle: string): Promise<boolean> {
  const hit = (await live(userId, kind)).find(({ id }) => deviceHandle(id) === handle);
  if (!hit) return false;
  await revokeFamily(userId, hit.id);
  return true;
}

export async function revokeOtherDevices(userId: string, kind: Kind, currentFamily: string): Promise<number> {
  const others = (await live(userId, kind)).filter(({ id }) => id !== currentFamily);
  for (const { id } of others) await revokeFamily(userId, id);
  return others.length;
}
