/**
 * Shared REST API route constants.
 */
export const API_ROUTES = {
  health: '/api/v1/health',
  ready: '/api/v1/ready',
  authLogin: '/api/v1/auth/login',
  authRefresh: '/api/v1/auth/refresh',
  authLogout: '/api/v1/auth/logout',
  authMe: '/api/v1/auth/me',
  aiQuery: '/api/v1/ai/query',
  aiChat: '/api/v1/ai/chat',
  aiConversations: '/api/v1/ai/conversations',
  aiFeedback: '/api/v1/ai/feedback',
  aiStatus: '/api/v1/ai/status',
} as const;

/**
 * Standard pagination metadata for list endpoints.
 */
export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/**
 * Standard success envelope returned by the API.
 */
export interface ApiSuccessResponse<T> {
  data: T;
  meta?: PaginationMeta;
}

/**
 * Standard error envelope returned by the API.
 */
export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
  };
}
