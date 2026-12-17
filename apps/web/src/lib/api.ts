import { createApiClient } from '@interviewforge/shared';

export { ApiError } from '@interviewforge/shared';
export const { api, setCsrf } = createApiClient('/api/v1');
