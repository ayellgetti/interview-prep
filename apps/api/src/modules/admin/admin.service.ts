import { prisma } from '../../lib/prisma';

export async function overview() {
  const [total, active, verified, staff] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { status: 'ACTIVE' } }),
    prisma.user.count({ where: { emailVerifiedAt: { not: null } } }),
    prisma.user.count({ where: { roles: { some: { role: { name: { in: ['SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'] } } } } } }),
  ]);
  return { users: { total, active, verified, staff } };
}

export async function listUsers(p: { page: number; pageSize: number; q?: string }) {
  const where = p.q ? { OR: [{ email: { contains: p.q, mode: 'insensitive' as const } }, { profile: { name: { contains: p.q, mode: 'insensitive' as const } } }] } : {};
  const [total, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (p.page - 1) * p.pageSize,
      take: p.pageSize,
      select: { id: true, email: true, status: true, emailVerifiedAt: true, createdAt: true, profile: { select: { name: true } }, roles: { select: { role: { select: { name: true } } } } },
    }),
  ]);
  return {
    total,
    items: rows.map((u) => ({ id: u.id, email: u.email, name: u.profile?.name ?? '', status: u.status, emailVerified: !!u.emailVerifiedAt, createdAt: u.createdAt, roles: u.roles.map((r) => r.role.name) })),
  };
}
