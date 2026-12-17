import type { Role } from '@interviewforge/shared';

declare global {
  namespace Express {
    interface Request {
      id: string;
      session?: { id: string; userId: string; roles: Role[]; permissions: string[] };
    }
  }
}
export {};
