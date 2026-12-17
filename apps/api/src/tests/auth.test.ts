import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../app';
import { prisma } from '../lib/prisma';
import { redis } from '../lib/redis';

const app = createApp();
const ORIGIN = 'http://localhost:5173';
const email = `t${Date.now()}@example.com`;
const password = 'correct-horse-battery';

const X = { 'X-Requested-With': 'interviewforge' };
const post = (path: string) => request(app).post(path).set('Origin', ORIGIN);
const refreshPost = (path: string, cookie: string) => post(path).set(X).set('Cookie', cookie);
const cookieOf = (res: request.Response) => (res.headers['set-cookie'] as unknown as string[] | undefined)?.[0]?.split(';')[0] ?? '';
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

async function tokenFromDb(type: 'EMAIL_VERIFY' | 'PASSWORD_RESET') {
  // Token is only stored hashed, so tests mint a known one directly.
  const { createHash, randomBytes } = await import('node:crypto');
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const token = randomBytes(32).toString('hex');
  await prisma.authToken.create({ data: { userId: user.id, type, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 60_000) } });
  return token;
}

describe('health', () => {
  it('live + ready', async () => {
    assert.equal((await request(app).get('/health/live')).status, 200);
    const r = await request(app).get('/health/ready');
    assert.equal(r.status, 200);
    assert.equal(r.body.db, true);
    assert.equal(r.body.redis, true);
  });
});

describe('auth', () => {
  let cookie = '';
  let access = '';

  before(async () => {
    await redis.flushdb();
  });
  after(async () => {
    await prisma.user.deleteMany({ where: { email } });
    await prisma.$disconnect();
    await redis.quit();
  });

  it('rejects invalid body', async () => {
    const r = await post('/api/v1/auth/register').send({ email: 'x', password: 'short', name: '' });
    assert.equal(r.status, 400);
    assert.equal(r.body.error.code, 'VALIDATION_ERROR');
  });

  it('rejects password over 72 bytes', async () => {
    const r = await post('/api/v1/auth/register').send({ email, password: 'a'.repeat(73), name: 'T' });
    assert.equal(r.status, 400);
  });

  it('registers (and gives the same response for a duplicate)', async () => {
    const body = { email, password, name: 'Test User' };
    const a = await post('/api/v1/auth/register').send(body);
    const b = await post('/api/v1/auth/register').send(body);
    assert.equal(a.status, 202);
    assert.deepEqual(a.body, b.body);
    const u = await prisma.user.findUniqueOrThrow({ where: { email }, include: { roles: { include: { role: true } } } });
    assert.deepEqual(u.roles.map((r) => r.role.name), ['FREE_USER']);
    assert.notEqual(u.passwordHash, password);
  });

  it('rejects bad credentials generically', async () => {
    const wrong = await post('/api/v1/auth/login').send({ email, password: 'wrong-password-x' });
    const nouser = await post('/api/v1/auth/login').send({ email: 'nobody@example.com', password: 'wrong-password-x' });
    assert.equal(wrong.status, 401);
    assert.deepEqual(wrong.body.error.message, nouser.body.error.message);
  });

  it('logs in: access token in body, refresh token in a scoped HttpOnly Strict cookie', async () => {
    const r = await post('/api/v1/auth/login').send({ email, password });
    assert.equal(r.status, 200);
    const setCookie = String(r.headers['set-cookie']);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Strict/);
    assert.match(setCookie, /Path=\/api\/v1\/auth/);
    cookie = cookieOf(r);
    access = r.body.data.accessToken;
    assert.ok(cookie.startsWith('if_rt='));
    assert.ok(!('csrfToken' in r.body.data));
    assert.equal(r.body.data.user.emailVerified, false);
  });

  it('/me needs a valid access token; the refresh cookie alone is not enough', async () => {
    assert.equal((await request(app).get('/api/v1/auth/me')).status, 401);
    assert.equal((await request(app).get('/api/v1/auth/me').set('Cookie', cookie)).status, 401);
    assert.equal((await request(app).get('/api/v1/auth/me').set(bearer(access.slice(0, -2) + 'xx'))).status, 401);
    const r = await request(app).get('/api/v1/auth/me').set(bearer(access));
    assert.equal(r.status, 200);
    assert.equal(r.body.data.user.email, email);
  });

  it('rejects alg:none, a refresh token used as access, and an admin-audience token', async () => {
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: 'x', iss: 'interviewforge', aud: 'user', fam: 'f', roles: [], permissions: [], exp: 9999999999 })}.`;
    assert.equal((await request(app).get('/api/v1/auth/me').set(bearer(none))).status, 401);
    assert.equal((await request(app).get('/api/v1/auth/me').set(bearer(cookie.split('=')[1]!))).status, 401);
    assert.equal((await request(app).get('/api/v1/admin/auth/me').set(bearer(access))).status, 401);
  });

  it('cookie endpoints need the X-Requested-With header; foreign origin is blocked', async () => {
    assert.equal((await post('/api/v1/auth/refresh').set('Cookie', cookie)).status, 403);
    assert.equal((await post('/api/v1/auth/logout').set('Cookie', cookie)).status, 403);
    const badOrigin = await request(app).post('/api/v1/auth/login').set('Origin', 'http://evil.example').send({ email, password });
    assert.equal(badOrigin.status, 403);
  });

  it('refresh rotates the token; replaying the old one revokes the device', async () => {
    const r1 = await refreshPost('/api/v1/auth/refresh', cookie);
    assert.equal(r1.status, 200);
    const next = cookieOf(r1);
    assert.notEqual(next, cookie);
    assert.equal((await request(app).get('/api/v1/auth/me').set(bearer(r1.body.data.accessToken))).status, 200);
    // Within the grace window a stale token is refused but does not revoke.
    assert.equal((await refreshPost('/api/v1/auth/refresh', cookie)).status, 401);
    assert.equal((await refreshPost('/api/v1/auth/refresh', next)).status, 200);
    // Past the grace window reuse means theft: expire the grace marker and replay.
    const stale = next;
    const fam = (await redis.keys('rtfam:*'))[0]!;
    const f = JSON.parse((await redis.get(fam))!);
    f.prevJti = JSON.parse(Buffer.from(stale.split('=')[1]!.split('.')[1]!, 'base64url').toString()).jti;
    f.rotatedAt = Date.now() - 60_000;
    await redis.set(fam, JSON.stringify(f), 'EX', 600);
    assert.equal((await refreshPost('/api/v1/auth/refresh', stale)).status, 401);
    assert.equal(await redis.exists(fam), 0);
  });

  it('refresh without a cookie, with garbage, or with an access token is 401', async () => {
    assert.equal((await post('/api/v1/auth/refresh').set(X)).status, 401);
    assert.equal((await refreshPost('/api/v1/auth/refresh', 'if_rt=garbage')).status, 401);
    assert.equal((await refreshPost('/api/v1/auth/refresh', `if_rt=${access}`)).status, 401);
  });

  it('verifies email with a single-use token', async () => {
    const login = await post('/api/v1/auth/login').send({ email, password });
    cookie = cookieOf(login);
    access = login.body.data.accessToken;
    const token = await tokenFromDb('EMAIL_VERIFY');
    assert.equal((await post('/api/v1/auth/verify-email').send({ token })).status, 200);
    assert.equal((await post('/api/v1/auth/verify-email').send({ token })).status, 400);
    const me = await request(app).get('/api/v1/auth/me').set(bearer(access));
    assert.equal(me.body.data.user.emailVerified, true);
  });

  it('password reset revokes refresh tokens', async () => {
    const token = await tokenFromDb('PASSWORD_RESET');
    const newPassword = 'another-long-password';
    assert.equal((await post('/api/v1/auth/reset-password').send({ token, password: newPassword })).status, 200);
    assert.equal((await refreshPost('/api/v1/auth/refresh', cookie)).status, 401);
    assert.equal((await post('/api/v1/auth/login').send({ email, password })).status, 401);
    const ok = await post('/api/v1/auth/login').send({ email, password: newPassword });
    assert.equal(ok.status, 200);
    cookie = cookieOf(ok);
  });

  it('logout revokes the refresh token and clears the cookie', async () => {
    const r = await refreshPost('/api/v1/auth/logout', cookie);
    assert.equal(r.status, 204);
    assert.match(String(r.headers['set-cookie']), /if_rt=;/);
    assert.equal((await refreshPost('/api/v1/auth/refresh', cookie)).status, 401);
  });

  it('rate-limits login attempts per email', async () => {
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await post('/api/v1/auth/login').send({ email, password: 'wrong-password-x' })).status;
    assert.equal(last, 429);
  });

  it('deactivated users cannot log in or refresh', async () => {
    await redis.flushdb();
    const ok = await post('/api/v1/auth/login').send({ email, password: 'another-long-password' });
    assert.equal(ok.status, 200);
    await prisma.user.update({ where: { email }, data: { status: 'DEACTIVATED' } });
    assert.equal((await refreshPost('/api/v1/auth/refresh', cookieOf(ok))).status, 401);
    assert.equal((await post('/api/v1/auth/login').send({ email, password: 'another-long-password' })).status, 401);
  });
});
