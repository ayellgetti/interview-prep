import { PrismaPg } from '@prisma/adapter-pg';
import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, ROLES } from '@interviewforge/shared';
import { PrismaClient } from '../src/generated/prisma/client';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

for (const key of PERMISSIONS) await prisma.permission.upsert({ where: { key }, update: {}, create: { key } });
for (const name of ROLES) {
  const role = await prisma.role.upsert({ where: { name }, update: {}, create: { name } });
  const perms = await prisma.permission.findMany({ where: { key: { in: [...DEFAULT_ROLE_PERMISSIONS[name]] } } });
  await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
  await prisma.rolePermission.createMany({ data: perms.map((p) => ({ roleId: role.id, permissionId: p.id })) });
}
console.log('seeded roles and permissions');
await prisma.$disconnect();
