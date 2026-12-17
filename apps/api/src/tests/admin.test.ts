import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../app';
import { prisma } from '../lib/prisma';
import { redis } from '../lib/redis';

const app = createApp();
const ORIGIN = 'http://localhost:5174';
const stamp = Date.now();
const password = 'correct-horse-battery';
const mk = (tag: string) => `adm-${tag}-${stamp}@example.com`;
const users = { admin: mk('admin'), cm: mk('cm'), learner: mk('learner') };

const post = (path: string) => request(app).post(path).set('Origin', ORIGIN);
const cookieOf = (res: request.Response) => (res.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;

async function seedUser(email: string, role: string) {
  const r = await prisma.role.findUniqueOrThrow({ where: { name: role } });
  await prisma.user.create({
    data: { email, passwordHash: await bcrypt.hash(password, 12), emailVerifiedAt: new Date(), profile: { create: { name: role } }, roles: { create: { roleId: r.id } } },
  });
}
const adminLogin = (email: string) => post('/api/v1/admin/auth/login').send({ email, password });

describe('admin area', () => {
  before(async () => {
    await redis.flushdb();
    await seedUser(users.admin, 'ADMIN');
    await seedUser(users.cm, 'CONTENT_MANAGER');
    await seedUser(users.learner, 'FREE_USER');
  });
  after(async () => {
    await prisma.user.deleteMany({ where: { email: { in: Object.values(users) } } });
    await prisma.$disconnect();
    await redis.quit();
  });

  it('refuses unauthenticated access', async () => {
    assert.equal((await request(app).get('/api/v1/admin/overview')).status, 401);
    assert.equal((await request(app).get('/api/v1/admin/users')).status, 401);
  });

  it('non-staff cannot log in to admin, with the same error as a wrong password', async () => {
    const learner = await adminLogin(users.learner);
    const wrong = await post('/api/v1/admin/auth/login').send({ email: users.admin, password: 'wrong-password-x' });
    assert.equal(learner.status, 401);
    assert.equal(learner.body.error.message, wrong.body.error.message);
  });

  it('a learner session cookie does not open admin routes (and vice versa)', async () => {
    const l = await post('/api/v1/auth/login').send({ email: users.learner, password });
    assert.equal(l.status, 200);
    assert.equal((await request(app).get('/api/v1/admin/overview').set('Cookie', cookieOf(l))).status, 401);

    const a = await adminLogin(users.admin);
    assert.equal(a.status, 200);
    assert.match(cookieOf(a), /^if_admin_sid=/);
    assert.equal((await request(app).get('/api/v1/auth/me').set('Cookie', cookieOf(a))).status, 401);
    // Replaying an admin session id under the learner cookie name must not work either.
    const sid = cookieOf(a).split('=')[1];
    assert.equal((await request(app).get('/api/v1/auth/me').set('Cookie', `if_sid=${sid}`)).status, 401);
  });

  it('ADMIN reads overview and paginated users', async () => {
    const a = await adminLogin(users.admin);
    const c = cookieOf(a);
    const o = await request(app).get('/api/v1/admin/overview').set('Cookie', c);
    assert.equal(o.status, 200);
    assert.ok(o.body.data.users.total >= 3);
    assert.ok(o.body.data.users.staff >= 2);

    const list = await request(app).get('/api/v1/admin/users?pageSize=2&page=1').set('Cookie', c);
    assert.equal(list.status, 200);
    assert.equal(list.body.data.length, 2);
    assert.equal(list.body.meta.pageSize, 2);
    assert.ok(!('passwordHash' in list.body.data[0]));

    const search = await request(app).get(`/api/v1/admin/users?q=${encodeURIComponent(users.cm)}`).set('Cookie', c);
    assert.deepEqual(search.body.data.map((u: { email: string }) => u.email), [users.cm]);
    assert.equal((await request(app).get('/api/v1/admin/users?pageSize=1000').set('Cookie', c)).status, 400);
  });

  it('CONTENT_MANAGER can log in but lacks users:read', async () => {
    const cm = await adminLogin(users.cm);
    assert.equal(cm.status, 200);
    assert.equal((await request(app).get('/api/v1/admin/overview').set('Cookie', cookieOf(cm))).status, 403);
    assert.equal((await request(app).get('/api/v1/admin/users').set('Cookie', cookieOf(cm))).status, 403);
  });

  it('admin logout needs CSRF and kills the session', async () => {
    const a = await adminLogin(users.admin);
    const c = cookieOf(a);
    assert.equal((await post('/api/v1/admin/auth/logout').set('Cookie', c)).status, 403);
    assert.equal((await post('/api/v1/admin/auth/logout').set('Cookie', c).set('X-CSRF-Token', a.body.data.csrfToken)).status, 204);
    assert.equal((await request(app).get('/api/v1/admin/overview').set('Cookie', c)).status, 401);
  });
});
