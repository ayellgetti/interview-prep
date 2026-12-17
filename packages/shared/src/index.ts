export const ROLES = ['SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER', 'PREMIUM_USER', 'FREE_USER'] as const;
export type Role = (typeof ROLES)[number];

export const STAFF_ROLES: readonly Role[] = ['SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'];

export const PERMISSIONS = [
  'content:read', 'content:write', 'content:submit', 'content:approve', 'content:publish',
  'content:archive', 'content:import', 'content:export', 'taxonomy:manage',
  'users:read', 'users:write', 'users:deactivate', 'roles:assign',
  'subscriptions:read', 'subscriptions:write', 'payments:read', 'coupons:manage',
  'ai:config', 'ai:prompts', 'ai:usage:read', 'reports:read', 'reports:moderate',
  'audit:read', 'settings:write',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

// Default role -> permission map; seeded into the DB, DB stays authoritative at runtime.
export const DEFAULT_ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  SUPER_ADMIN: PERMISSIONS,
  ADMIN: PERMISSIONS.filter((p) => p !== 'settings:write'),
  CONTENT_MANAGER: ['content:read', 'content:write', 'content:submit', 'content:import', 'content:export', 'taxonomy:manage'],
  PREMIUM_USER: [],
  FREE_USER: [],
};

export { ApiError, createApiClient } from './api-client';
