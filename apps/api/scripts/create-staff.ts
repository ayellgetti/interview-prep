// Usage: pnpm --filter @interviewforge/api staff <email> <password> <SUPER_ADMIN|ADMIN|CONTENT_MANAGER> [name]
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcryptjs';
import { registerSchema } from '@interviewforge/validation';
import { STAFF_ROLES } from '@interviewforge/shared';
import { PrismaClient } from '../src/generated/prisma/client';

const [email, password, role, name = 'Staff'] = process.argv.slice(2);
if (!email || !password || !role || !STAFF_ROLES.includes(role as never)) {
  console.error('usage: staff <email> <password> <SUPER_ADMIN|ADMIN|CONTENT_MANAGER> [name]');
  process.exit(1);
}
const input = registerSchema.parse({ email, password, name });
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const roleRow = await prisma.role.findUniqueOrThrow({ where: { name: role } });
const passwordHash = await bcrypt.hash(input.password, Number(process.env.BCRYPT_COST ?? 12));
const user = await prisma.user.upsert({
  where: { email: input.email },
  update: { passwordHash, emailVerifiedAt: new Date() },
  create: { email: input.email, passwordHash, emailVerifiedAt: new Date(), profile: { create: { name: input.name } } },
});
await prisma.userRole.upsert({ where: { userId_roleId: { userId: user.id, roleId: roleRow.id } }, update: {}, create: { userId: user.id, roleId: roleRow.id } });
console.log(`staff user ${input.email} has role ${role}`);
await prisma.$disconnect();
