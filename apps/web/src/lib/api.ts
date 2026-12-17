import { createApiClient } from '@interviewforge/shared';

export { ApiError } from '@interviewforge/shared';
export const { api, refreshSession, setAccessToken } = createApiClient('/api/v1');
