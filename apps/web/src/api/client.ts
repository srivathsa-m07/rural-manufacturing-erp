import {
  API_ROUTES,
  type ApiErrorResponse,
  type ApiSuccessResponse,
  type AuthTokensResponse,
  type PaginationMeta,
} from '@kottravai/shared';

const rawEnv = (import.meta as { env?: { VITE_API_BASE_URL?: string } }).env;
const apiBaseUrl = (rawEnv?.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

export interface ApiResult<T> {
  data: T;
  meta?: PaginationMeta;
}

type TokenProvider = () => {
  accessToken: string | null;
  refreshToken: string | null;
  onTokensRefreshed: (tokens: AuthTokensResponse) => void;
  onSessionExpired: () => void;
};

let tokenProvider: TokenProvider | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function registerTokenProvider(provider: TokenProvider): void {
  tokenProvider = provider;
}

async function parseErrorResponse(res: Response): Promise<ApiClientError> {
  try {
    const body = (await res.json()) as Partial<ApiErrorResponse>;
    if (body.error?.code && body.error.message) {
      return new ApiClientError(res.status, body.error.code, body.error.message);
    }
  } catch {
    // ignore JSON parse errors on non-JSON responses
  }
  return new ApiClientError(
    res.status,
    'HTTP_ERROR',
    `Request failed with status ${String(res.status)}`,
  );
}

async function attemptTokenRefresh(): Promise<string | null> {
  if (!tokenProvider) return null;
  const { refreshToken, onTokensRefreshed, onSessionExpired } = tokenProvider();
  if (!refreshToken) {
    onSessionExpired();
    return null;
  }

  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${apiBaseUrl}${API_ROUTES.authRefresh}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (!res.ok) {
          onSessionExpired();
          return null;
        }
        const body = (await res.json()) as ApiSuccessResponse<AuthTokensResponse>;
        onTokensRefreshed(body.data);
        return body.data.accessToken;
      } catch {
        onSessionExpired();
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }

  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true,
): Promise<ApiResult<T>> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }

  const accessToken = tokenProvider?.().accessToken ?? null;
  if (accessToken && !headers.has('authorization')) {
    headers.set('authorization', `Bearer ${accessToken}`);
  }

  const res = await fetch(`${apiBaseUrl}${path}`, {
    ...options,
    headers,
  });

  if (
    res.status === 401 &&
    retryOn401 &&
    path !== API_ROUTES.authLogin &&
    path !== API_ROUTES.authRefresh
  ) {
    const newToken = await attemptTokenRefresh();
    if (newToken) {
      headers.set('authorization', `Bearer ${newToken}`);
      return apiRequest<T>(path, { ...options, headers }, false);
    }
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const body = (await res.json()) as ApiSuccessResponse<T>;
  return body.meta ? { data: body.data, meta: body.meta } : { data: body.data };
}
