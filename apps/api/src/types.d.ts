import type { Role } from '@interviewforge/shared';

declare global {
  namespace Express {
    interface Request {
      id: string;
      auth?: { userId: string; family: string; roles: Role[]; permissions: string[] };
    }
  }
}
export {};
