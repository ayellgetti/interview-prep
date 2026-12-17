import type { UpdateProfileInput } from '@interviewforge/validation';
import { prisma } from '../../lib/prisma';

const toDto = (u: { id: string; email: string; emailVerifiedAt: Date | null; createdAt: Date; profile: { name: string; targetRole: string | null; interviewDate: Date | null; timezone: string } | null }) => ({
  id: u.id,
  email: u.email,
  emailVerified: !!u.emailVerifiedAt,
  createdAt: u.createdAt,
  name: u.profile?.name ?? '',
  targetRole: u.profile?.targetRole ?? null,
  interviewDate: u.profile?.interviewDate?.toISOString().slice(0, 10) ?? null,
  timezone: u.profile?.timezone ?? 'UTC',
});

export async function getProfile(userId: string) {
  return toDto(await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { profile: true } }));
}

export async function updateProfile(userId: string, input: UpdateProfileInput) {
  const { interviewDate, ...rest } = input;
  const data = { ...rest, ...(interviewDate !== undefined && { interviewDate: interviewDate === null ? null : new Date(`${interviewDate}T00:00:00Z`) }) };
  await prisma.userProfile.update({ where: { userId }, data });
  return getProfile(userId);
}
