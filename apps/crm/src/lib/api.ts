import { createApiClient } from '@interviewforge/shared';

export { ApiError } from '@interviewforge/shared';
export const { api, apiRaw, setCsrf } = createApiClient('/api/v1/admin');
