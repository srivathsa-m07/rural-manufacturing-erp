import type {
  ApiErrorResponse,
  HealthCheckResponse,
  ReadinessCheckResponse,
} from '@kottravai/shared';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { parseCorsOrigins } from '../src/config/env.js';
import { BadRequestError, parsePagination } from '../src/lib/http.js';

async function startTestServer(pingDatabase: () => Promise<boolean>) {
  const app = createApp({ pingDatabase });
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => {
      resolve(s);
    });
  });
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${String(address.port)}`;
  return { server, baseUrl };
}

void describe('Core ERP Backend API Foundation', () => {
  let baseUrl = '';
  let closeServer: (() => Promise<void>) | undefined;
  let dbAvailable = true;

  before(async () => {
    const started = await startTestServer(() => Promise.resolve(dbAvailable));
    baseUrl = started.baseUrl;
    closeServer = () =>
      new Promise<void>((resolve, reject) => {
        started.server.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      });
  });

  after(async () => {
    if (closeServer) {
      await closeServer();
    }
  });

  void it('GET /health returns 200 liveness and security headers', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');

    const body = (await res.json()) as HealthCheckResponse;
    assert.equal(body.status, 'ok');
    assert.equal(body.service, '@kottravai/api');
    assert.equal(typeof body.timestamp, 'string');
    assert.equal(typeof body.uptimeSeconds, 'number');
  });

  void it('GET /api/v1/health returns 200 API liveness', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as HealthCheckResponse;
    assert.equal(body.status, 'ok');
  });

  void it('GET /api/v1/ready returns 200 when database is connected', async () => {
    dbAvailable = true;
    const res = await fetch(`${baseUrl}/api/v1/ready`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as ReadinessCheckResponse;
    assert.equal(body.status, 'ready');
    assert.equal(body.database, 'connected');
  });

  void it('GET /api/v1/ready returns 503 safely when database is unavailable', async () => {
    dbAvailable = false;
    const res = await fetch(`${baseUrl}/api/v1/ready`);
    assert.equal(res.status, 503);
    const body = (await res.json()) as ReadinessCheckResponse;
    assert.equal(body.status, 'not_ready');
    assert.equal(body.database, 'unavailable');
  });

  void it('returns standardized 404 JSON for unknown routes', async () => {
    const res = await fetch(`${baseUrl}/api/v1/nonexistent`);
    assert.equal(res.status, 404);
    const body = (await res.json()) as ApiErrorResponse;
    assert.equal(body.error.code, 'NOT_FOUND');
  });

  void it('returns standardized 400 INVALID_JSON for malformed JSON payloads', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"bad": ',
    });
    assert.equal(res.status, 400);
    const body = (await res.json()) as ApiErrorResponse;
    assert.equal(body.error.code, 'INVALID_JSON');
  });

  void it('parsePagination validates defaults, bounds, and rejects invalid inputs', () => {
    assert.deepEqual(parsePagination({}), {
      page: 1,
      pageSize: 20,
      skip: 0,
      take: 20,
    });
    assert.deepEqual(parsePagination({ page: '2', pageSize: '50' }), {
      page: 2,
      pageSize: 50,
      skip: 50,
      take: 50,
    });
    assert.throws(() => parsePagination({ page: '0' }), BadRequestError);
    assert.throws(() => parsePagination({ pageSize: '101' }), BadRequestError);
    assert.throws(() => parsePagination({ page: 'abc' }), BadRequestError);
  });

  void it('parseCorsOrigins normalizes trailing slashes and supports multiple origins', () => {
    assert.deepEqual(parseCorsOrigins('https://kottravai.vercel.app/'), [
      'https://kottravai.vercel.app',
    ]);
    assert.deepEqual(parseCorsOrigins('https://app.vercel.app/, https://erp.example.com// '), [
      'https://app.vercel.app',
      'https://erp.example.com',
    ]);
    assert.deepEqual(parseCorsOrigins('   '), ['http://localhost:5173']);
  });
});
