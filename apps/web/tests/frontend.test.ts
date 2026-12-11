import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApiClientError, apiRequest, registerTokenProvider } from '../src/api/client.ts';
import { getSuggestedPrompts, WELCOME_MESSAGE } from '../src/components/ai/suggestions.ts';
import { formatInr, suggestDocCode } from '../src/components/ui/csvExport.ts';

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

void describe('Kottravai AI Chat Helpers & Role-Scoped Suggestions', () => {
  void it('exposes the Kottravai AI welcome message', () => {
    assert.ok(WELCOME_MESSAGE.includes("Hello! I'm Kottravai AI, your ERP operational assistant."));
  });

  void it('filters suggested prompts based on user permissions', () => {
    const orderPrompts = getSuggestedPrompts((perm) => perm === 'orders:read');
    assert.equal(orderPrompts.length, 1);
    assert.ok(orderPrompts[0]?.prompt.toLowerCase().includes('orders'));

    const nonePrompts = getSuggestedPrompts(() => false);
    assert.equal(nonePrompts.length, 0);

    const allPrompts = getSuggestedPrompts(() => true);
    assert.equal(allPrompts.length, 7);
  });

  void it('handles AI chat API errors cleanly via ApiClientError', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = () =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            error: {
              code: 'AI_READ_ONLY_VIOLATION',
              message: 'The AI assistant is strictly read-only.',
            },
          }),
          { status: 403, headers: { 'content-type': 'application/json' } },
        ),
      );

    try {
      await assert.rejects(
        () =>
          apiRequest('/api/v1/ai/chat', {
            method: 'POST',
            body: JSON.stringify({ message: 'Approve payment' }),
          }),
        (err: unknown) =>
          err instanceof ApiClientError &&
          err.status === 403 &&
          err.code === 'AI_READ_ONLY_VIOLATION',
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

void describe('Enterprise UI Formatting & Document Helpers', () => {
  void it('formats INR amounts safely including nulls and strings', () => {
    const out = formatInr('17000.50');
    assert.ok(out.includes('17,000.5'));
    assert.ok(formatInr(null).includes('0'));
  });

  void it('generates readable document code prefixes with current year', () => {
    const code = suggestDocCode('SO');
    assert.match(code, /^SO-\d{4}-\d{4}-\d{4}$/);
  });
});
