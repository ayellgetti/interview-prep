import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { STAFF_ROLES, type Role } from '@interviewforge/shared';
import type { LoginInput, RegisterInput } from '@interviewforge/validation';
import { env } from '../../config/env';
import { badRequest, unauthorized } from '../../lib/errors';
import { sendMail } from '../../lib/mailer';
import { prisma } from '../../lib/prisma';
import { issueRefresh, revokeAll, revokeFamily, rotateRefresh, signAccess, type Client, type Kind } from './token';

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
// Compared against when the user is unknown so response time doesn't reveal account existence.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', env.BCRYPT_COST);

async function issueToken(userId: string, type: 'EMAIL_VERIFY' | 'PASSWORD_RESET', ttlMs: number) {
  const token = randomBytes(32).toString('hex');
  await prisma.authToken.create({ data: { userId, type, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ttlMs) } });
  return token;
}

async function consumeToken(token: string, type: 'EMAIL_VERIFY' | 'PASSWORD_RESET') {
  const rec = await prisma.authToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!rec || rec.type !== type || rec.usedAt || rec.expiresAt < new Date()) throw badRequest('Invalid or expired token');
  // Conditional update makes the token single-use even under concurrent requests.
  const res = await prisma.authToken.updateMany({ where: { id: rec.id, usedAt: null }, data: { usedAt: new Date() } });
  if (res.count !== 1) throw badRequest('Invalid or expired token');
  return rec.userId;
}

export async function register(input: RegisterInput): Promise<void> {
  const exists = await prisma.user.findUnique({ where: { email: input.email } });
  if (exists) return; // identical response to a new signup: no account enumeration
  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_COST);
  const role = await prisma.role.findUniqueOrThrow({ where: { name: 'FREE_USER' } });
  const user = await prisma.user.create({
    data: {
      email: input.email,
      passwordHash,
      profile: { create: { name: input.name } },
      roles: { create: { roleId: role.id } },
    },
  });
  const token = await issueToken(user.id, 'EMAIL_VERIFY', 24 * 3600_000);
  await sendMail(user.email, 'Verify your InterviewForge email', `Verify: ${env.APP_URL}/verify-email?token=${token}`);
}

const userInclude = { profile: true, roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } } as const;
type FullUser = NonNullable<Awaited<ReturnType<typeof findFull>>>;
const findFull = (where: { id: string } | { email: string }) => prisma.user.findUnique({ where, include: userInclude });

/** Same error as a bad password so the admin login can't be used to probe which accounts are staff. */
function authorize(user: FullUser, kind: Kind) {
  if (user.status !== 'ACTIVE') throw unauthorized('Invalid email or password');
  const roles = user.roles.map((r) => r.role.name as Role);
  if (kind === 'admin' && !roles.some((r) => STAFF_ROLES.includes(r))) throw unauthorized('Invalid email or password');
  const permissions = [...new Set(user.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.key)))];
  return { roles, permissions };
}

async function accessFor(user: FullUser, kind: Kind, family: string) {
  const { roles, permissions } = authorize(user, kind);
  return { accessToken: await signAccess({ userId: user.id, roles, permissions, family }, kind), permissions, user: publicUser(user, roles) };
}

export async function login(input: LoginInput, kind: Kind = 'user', client: Client = {}) {
  const user = await findFull({ email: input.email });
  const ok = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw unauthorized('Invalid email or password');
  authorize(user, kind);
  const rt = await issueRefresh(user.id, kind, client);
  return { ...(await accessFor(user, kind, rt.family)), refreshToken: rt.token, refreshSeconds: rt.seconds };
}

/** Exchanges a refresh token for a new access + refresh pair. Roles and status are re-read, so changes apply here. */
export async function refresh(token: string, kind: Kind = 'user', client: Client = {}) {
  const rt = await rotateRefresh(token, kind, client);
  const user = await findFull({ id: rt.userId });
  try {
    if (!user) throw unauthorized();
    return { ...(await accessFor(user, kind, rt.family)), refreshToken: rt.token, refreshSeconds: rt.seconds };
  } catch (e) {
    await revokeFamily(rt.userId, rt.family); // deactivated or no longer staff
    throw e;
  }
}

export async function me(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { profile: true, roles: { include: { role: true } } } });
  return publicUser(user, user.roles.map((r) => r.role.name as Role));
}

export async function verifyEmail(token: string) {
  const userId = await consumeToken(token, 'EMAIL_VERIFY');
  await prisma.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
}

export async function forgotPassword(email: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.status !== 'ACTIVE') return; // generic response either way
  const token = await issueToken(user.id, 'PASSWORD_RESET', 45 * 60_000);
  await sendMail(user.email, 'Reset your InterviewForge password', `Reset: ${env.APP_URL}/reset-password?token=${token}`);
}

export async function resetPassword(token: string, password: string) {
  const userId = await consumeToken(token, 'PASSWORD_RESET');
  const passwordHash = await bcrypt.hash(password, env.BCRYPT_COST);
  await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
  await revokeAll(userId);
}

function publicUser(
  user: { id: string; email: string; emailVerifiedAt: Date | null; profile: { name: string } | null },
  roles: Role[],
) {
  return { id: user.id, email: user.email, name: user.profile?.name ?? '', emailVerified: !!user.emailVerifiedAt, roles };
}
