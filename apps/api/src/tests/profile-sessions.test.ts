import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../app';
import { prisma } from '../lib/prisma';
import { redis } from '../lib/redis';

const app = createApp();
const ORIGIN = 'http://localhost:5173';
const stamp = Date.now();
const password = 'correct-horse-battery';
const emails = { a: `ps-a-${stamp}@example.com`, b: `ps-b-${stamp}@example.com` };

type Sess = { cookie: string; csrf: string };
async function login(email: string, ua = 'test-agent'): Promise<Sess> {
  const r = await request(app).post('/api/v1/auth/login').set('Origin', ORIGIN).set('User-Agent', ua).send({ email, password });
  assert.equal(r.status, 200);
  return { cookie: (r.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!, csrf: r.body.data.csrfToken };
}
const get = (path: string, s: Sess) => request(app).get(path).set('Cookie', s.cookie);
const patch = (path: string, s: Sess) => request(app).patch(path).set('Origin', ORIGIN).set('Cookie', s.cookie).set('X-CSRF-Token', s.csrf);
const del = (path: string, s: Sess) => request(app).delete(path).set('Origin', ORIGIN).set('Cookie', s.cookie).set('X-CSRF-Token', s.csrf);

// File-level hooks: both describes share the DB/Redis connections.
before(async () => {
  await redis.flushdb();
  const role = await prisma.role.findUniqueOrThrow({ where: { name: 'FREE_USER' } });
  for (const [k, email] of Object.entries(emails))
    await prisma.user.create({ data: { email, passwordHash: await bcrypt.hash(password, 12), profile: { create: { name: `User ${k}` } }, roles: { create: { roleId: role.id } } } });
});
after(async () => {
  await prisma.user.deleteMany({ where: { email: { in: Object.values(emails) } } });
  await prisma.$disconnect();
  await redis.quit();
});

describe('profile', () => {
  it('requires a session', async () => {
    assert.equal((await request(app).get('/api/v1/users/me')).status, 401);
  });

  it('reads and updates only the caller\'s profile', async () => {
    const a = await login(emails.a);
    const me = await get('/api/v1/users/me', a);
    assert.equal(me.body.data.email, emails.a);
    assert.equal(me.body.data.timezone, 'UTC');
    assert.ok(!('passwordHash' in me.body.data));

    const upd = await patch('/api/v1/users/me', a).send({ name: ' Ada ', targetRole: 'Senior React Developer', interviewDate: '2027-03-01', timezone: 'Asia/Kolkata' });
    assert.equal(upd.status, 200);
    assert.deepEqual([upd.body.data.name, upd.body.data.targetRole, upd.body.data.interviewDate, upd.body.data.timezone], ['Ada', 'Senior React Developer', '2027-03-01', 'Asia/Kolkata']);

    const cleared = await patch('/api/v1/users/me', a).send({ interviewDate: null, targetRole: null });
    assert.equal(cleared.body.data.interviewDate, null);
    assert.equal(cleared.body.data.name, 'Ada'); // untouched fields persist

    const b = await login(emails.b);
    assert.equal((await get('/api/v1/users/me', b)).body.data.name, 'User b');
  });

  it('rejects bad input and attempts to set other fields', async () => {
    const a = await login(emails.a);
    for (const body of [{}, { name: '' }, { timezone: 'Mars/Base' }, { interviewDate: '03/01/2027' }, { interviewDate: '2027-13-45' }, { userId: 'x', name: 'y' }, { email: 'new@example.com' }]) {
      const r = await patch('/api/v1/users/me', a).send(body);
      assert.equal(r.status, 400, JSON.stringify(body));
    }
  });

  it('PATCH needs the CSRF token', async () => {
    const a = await login(emails.a);
    const r = await request(app).patch('/api/v1/users/me').set('Origin', ORIGIN).set('Cookie', a.cookie).send({ name: 'x' });
    assert.equal(r.status, 403);
  });
});

describe('sessions', () => {
  it('lists own sessions without exposing session ids', async () => {
    const s1 = await login(emails.a, 'Laptop');
    const s2 = await login(emails.a, 'Phone');
    const r = await get('/api/v1/auth/sessions', s1);
    assert.equal(r.status, 200);
    const list = r.body.data as { handle: string; current: boolean; userAgent: string }[];
    assert.ok(list.length >= 2);
    assert.equal(list.filter((x) => x.current).length, 1);
    assert.ok(list.some((x) => x.userAgent === 'Phone'));
    const raw = JSON.stringify(r.body);
    assert.ok(!raw.includes(s1.cookie.split('=')[1]!) && !raw.includes(s2.cookie.split('=')[1]!));
  });

  it('revokes another session by handle and kills it', async () => {
    const keep = await login(emails.a, 'Keep');
    const victim = await login(emails.a, 'Victim');
    const list = (await get('/api/v1/auth/sessions', keep)).body.data as { handle: string; userAgent: string }[];
    const handle = list.find((x) => x.userAgent === 'Victim')!.handle;
    assert.equal((await del(`/api/v1/auth/sessions/${handle}`, keep)).status, 204);
    assert.equal((await get('/api/v1/auth/me', victim)).status, 401);
    assert.equal((await get('/api/v1/auth/me', keep)).status, 200);
    assert.equal((await del(`/api/v1/auth/sessions/${handle}`, keep)).status, 404); // already gone
  });

  it('cannot revoke someone else\'s session, nor the current one via this route', async () => {
    const a = await login(emails.a);
    const b = await login(emails.b);
    const bHandle = ((await get('/api/v1/auth/sessions', b)).body.data as { handle: string; current: boolean }[]).find((x) => x.current)!.handle;
    assert.equal((await del(`/api/v1/auth/sessions/${bHandle}`, a)).status, 404);
    assert.equal((await get('/api/v1/auth/me', b)).status, 200);
    const aHandle = ((await get('/api/v1/auth/sessions', a)).body.data as { handle: string; current: boolean }[]).find((x) => x.current)!.handle;
    assert.equal((await del(`/api/v1/auth/sessions/${aHandle}`, a)).status, 400);
  });

  it('revokes all other sessions and keeps the current one', async () => {
    const cur = await login(emails.a, 'Current');
    const other = await login(emails.a, 'Other');
    const r = await del('/api/v1/auth/sessions', cur);
    assert.equal(r.status, 200);
    assert.ok(r.body.data.revoked >= 1);
    assert.equal((await get('/api/v1/auth/me', other)).status, 401);
    assert.equal((await get('/api/v1/auth/me', cur)).status, 200);
    assert.equal((await get('/api/v1/auth/sessions', cur)).body.data.length, 1);
  });
});
