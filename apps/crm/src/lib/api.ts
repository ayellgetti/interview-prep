import { createApiClient } from '@interviewforge/shared';

export { ApiError } from '@interviewforge/shared';
export const { api, apiRaw, refreshSession, setAccessToken } = createApiClient('/api/v1/admin');
