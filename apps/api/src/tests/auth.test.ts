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

const post = (path: string) => request(app).post(path).set('Origin', ORIGIN);
const cookieOf = (res: request.Response) => (res.headers['set-cookie'] as unknown as string[] | undefined)?.[0]?.split(';')[0] ?? '';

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
  let csrf = '';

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

  it('logs in, sets HttpOnly cookie, returns csrf', async () => {
    const r = await post('/api/v1/auth/login').send({ email, password });
    assert.equal(r.status, 200);
    assert.match(String(r.headers['set-cookie']), /HttpOnly/);
    cookie = cookieOf(r);
    csrf = r.body.data.csrfToken;
    assert.ok(cookie.startsWith('if_sid='));
    assert.equal(r.body.data.user.emailVerified, false);
  });

  it('/me needs a session', async () => {
    assert.equal((await request(app).get('/api/v1/auth/me')).status, 401);
    const r = await request(app).get('/api/v1/auth/me').set('Cookie', cookie);
    assert.equal(r.status, 200);
    assert.equal(r.body.data.user.email, email);
  });

  it('blocks mutating request without CSRF and foreign origin', async () => {
    const noCsrf = await post('/api/v1/auth/logout').set('Cookie', cookie);
    assert.equal(noCsrf.status, 403);
    const badOrigin = await request(app).post('/api/v1/auth/login').set('Origin', 'http://evil.example').send({ email, password });
    assert.equal(badOrigin.status, 403);
  });

  it('verifies email with a single-use token', async () => {
    const token = await tokenFromDb('EMAIL_VERIFY');
    assert.equal((await post('/api/v1/auth/verify-email').send({ token })).status, 200);
    assert.equal((await post('/api/v1/auth/verify-email').send({ token })).status, 400);
    const me = await request(app).get('/api/v1/auth/me').set('Cookie', cookie);
    assert.equal(me.body.data.user.emailVerified, true);
  });

  it('password reset revokes existing sessions', async () => {
    const token = await tokenFromDb('PASSWORD_RESET');
    const newPassword = 'another-long-password';
    assert.equal((await post('/api/v1/auth/reset-password').send({ token, password: newPassword })).status, 200);
    assert.equal((await request(app).get('/api/v1/auth/me').set('Cookie', cookie)).status, 401);
    assert.equal((await post('/api/v1/auth/login').send({ email, password })).status, 401);
    const ok = await post('/api/v1/auth/login').send({ email, password: newPassword });
    assert.equal(ok.status, 200);
    cookie = cookieOf(ok);
    csrf = ok.body.data.csrfToken;
  });

  it('logs out with CSRF token', async () => {
    const r = await post('/api/v1/auth/logout').set('Cookie', cookie).set('X-CSRF-Token', csrf);
    assert.equal(r.status, 204);
    assert.equal((await request(app).get('/api/v1/auth/me').set('Cookie', cookie)).status, 401);
  });

  it('rate-limits login attempts per email', async () => {
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await post('/api/v1/auth/login').send({ email, password: 'wrong-password-x' })).status;
    assert.equal(last, 429);
  });

  it('deactivated users cannot log in', async () => {
    await redis.flushdb();
    await prisma.user.update({ where: { email }, data: { status: 'DEACTIVATED' } });
    assert.equal((await post('/api/v1/auth/login').send({ email, password: 'another-long-password' })).status, 401);
  });
});
