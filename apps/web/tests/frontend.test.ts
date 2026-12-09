import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApiClientError, apiRequest, registerTokenProvider } from '../src/api/client.ts';

void describe('Frontend API Client & Auth Lifecycle', () => {
  void it('ApiClientError preserves status and error code', () => {
    const err = new ApiClientError(403, 'FORBIDDEN', 'Insufficient permissions.');
    assert.equal(err.status, 403);
    assert.equal(err.code, 'FORBIDDEN');
    assert.equal(err.message, 'Insufficient permissions.');
  });

  void it('attaches Bearer token and parses ApiSuccessResponse', async () => {
    registerTokenProvider(() => ({
      accessToken: 'test-access-token',
      refreshToken: 'test-refresh-token',
      onTokensRefreshed: () => undefined,
      onSessionExpired: () => undefined,
    }));

    const originalFetch = globalThis.fetch;
    globalThis.fetch = (_input: unknown, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      assert.equal(headers.get('authorization'), 'Bearer test-access-token');
      return Promise.resolve(
        new Response(JSON.stringify({ data: { ok: true } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    };

    try {
      const res = await apiRequest<{ ok: boolean }>('/api/v1/health');
      assert.deepEqual(res.data, { ok: true });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  void it('throws ApiClientError on 403 Forbidden responses', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = () =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            error: { code: 'FORBIDDEN', message: 'Insufficient permissions.' },
          }),
          { status: 403, headers: { 'content-type': 'application/json' } },
        ),
      );

    try {
      await assert.rejects(
        () => apiRequest('/api/v1/artisans/payments'),
        (err: unknown) => err instanceof ApiClientError && err.status === 403,
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  void it('refreshes access token on 401 and retries the original request', async () => {
    let refreshed = false;
    registerTokenProvider(() => ({
      accessToken: 'expired-token',
      refreshToken: 'valid-refresh',
      onTokensRefreshed: () => {
        refreshed = true;
      },
      onSessionExpired: () => undefined,
    }));

    const originalFetch = globalThis.fetch;
    let callCount = 0;
    globalThis.fetch = (input: unknown) => {
      callCount += 1;
      const url = typeof input === 'string' ? input : '';
      if (url.endsWith('/api/v1/auth/refresh')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              data: {
                accessToken: 'fresh-access',
                refreshToken: 'fresh-refresh',
                expiresInSeconds: 900,
                user: {
                  id: 'u1',
                  email: 'u@example.test',
                  fullName: 'User',
                  roleCode: 'MANAGEMENT',
                  permissions: [],
                  clusterId: null,
                },
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      if (callCount === 1) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Expired' } }), {
            status: 401,
            headers: { 'content-type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ data: { ok: true } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    };

    try {
      const res = await apiRequest<{ ok: boolean }>('/api/v1/dashboard/summary');
      assert.equal(refreshed, true);
      assert.deepEqual(res.data, { ok: true });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
