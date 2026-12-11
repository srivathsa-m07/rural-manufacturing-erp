import { Prisma } from '@prisma/client';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { BadRequestError, ForbiddenError } from '../src/lib/http.js';
import { requirePermission } from '../src/middleware/auth.js';
import { signAccessToken } from '../src/modules/auth/token.js';
import { getPermissionsForRole } from '../src/modules/auth/permissions.js';
import { computeMaterialRequirement } from '../src/modules/bom/bom.service.js';
import { getExecutiveAnalytics } from '../src/modules/dashboard/dashboard.service.js';
import { resolveSafeStoragePath } from '../src/modules/documents/storage.js';

void describe('Enterprise BOM & Material Planning', () => {
  void it('calculates required quantity with wastage and identifies shortages', () => {
    const res = computeMaterialRequirement(
      new Prisma.Decimal('10'),
      new Prisma.Decimal('2.5000'),
      new Prisma.Decimal('10.00'),
      new Prisma.Decimal('20.000'),
    );

    assert.equal(res.requiredQuantity, '27.5');
    assert.equal(res.onHandQuantity, '20');
    assert.equal(res.shortageQuantity, '7.5');
  });

  void it('returns zero shortage when on-hand stock covers requirement', () => {
    const res = computeMaterialRequirement(
      new Prisma.Decimal('5'),
      new Prisma.Decimal('2.0000'),
      new Prisma.Decimal('0.00'),
      new Prisma.Decimal('15.000'),
    );

    assert.equal(res.requiredQuantity, '10');
    assert.equal(res.shortageQuantity, '0');
  });
});

void describe('Enterprise Endpoints RBAC & Auth Contracts', () => {
  const app = createApp();
  let server: ReturnType<typeof app.listen>;
  let baseUrl = '';

  before(async () => {
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const address = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${String(address.port)}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  });

  void it('rejects unauthenticated access to /api/v1/org/users', async () => {
    const res = await fetch(`${baseUrl}/api/v1/org/users`);
    assert.equal(res.status, 401);
  });

  void it('forbids users:manage, audit:read, and finance:read when permissions are missing', () => {
    const viewerAuth = {
      userId: 'user-viewer',
      email: 'viewer@kottravai.test',
      fullName: 'Viewer',
      role: 'ARTISAN',
      clusterId: 'cluster-1',
      permissions: ['orders:read'],
    };

    for (const perm of [
      'users:manage',
      'audit:read',
      'finance:read',
      'orders:write',
      'inventory:read',
      'quality:write',
    ] as const) {
      let caught: unknown;
      requirePermission(perm)(
        { authUser: viewerAuth } as unknown as Parameters<ReturnType<typeof requirePermission>>[0],
        null as unknown as Parameters<ReturnType<typeof requirePermission>>[1],
        (err?: unknown) => {
          caught = err;
        },
      );
      assert.ok(caught instanceof ForbiddenError, `Expected ForbiddenError for ${perm}`);
    }
  });

  void it('rejects unauthenticated access to /api/v1/notifications/summary', async () => {
    const res = await fetch(`${baseUrl}/api/v1/notifications/summary`);
    assert.equal(res.status, 401);
  });

  void it('rejects unauthenticated access to /api/v1/sales-orders/:id/dispatches and /api/v1/inventory/reorder-alerts', async () => {
    const dispatchRes = await fetch(`${baseUrl}/api/v1/sales-orders/order-1/dispatches`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dispatchNumber: 'DSP-1', quantityDispatched: '5' }),
    });
    assert.equal(dispatchRes.status, 401);

    const reorderRes = await fetch(`${baseUrl}/api/v1/inventory/reorder-alerts`);
    assert.equal(reorderRes.status, 401);

    const docsRes = await fetch(`${baseUrl}/api/v1/documents?entityType=SalesOrder&entityId=o1`);
    assert.equal(docsRes.status, 401);

    const downloadRes = await fetch(`${baseUrl}/api/v1/documents/doc-1/download`);
    assert.equal(downloadRes.status, 401);

    const readAllRes = await fetch(`${baseUrl}/api/v1/notifications/read-all`, {
      method: 'PATCH',
    });
    assert.equal(readAllRes.status, 401);
  });

  void it('rejects path traversal in document storage keys', () => {
    assert.throws(() => resolveSafeStoragePath('../secret.txt'), BadRequestError);
    assert.throws(() => resolveSafeStoragePath('orders/../../etc/passwd'), BadRequestError);
  });

  void it('enforces auth and RBAC on new enterprise list and analytics routes', async () => {
    for (const path of [
      '/api/v1/dashboard/analytics',
      '/api/v1/production/assignments',
      '/api/v1/production/work-logs',
      '/api/v1/artisans/attendance',
      '/api/v1/artisans/work-rates',
      '/api/v1/artisans/earnings',
      '/api/v1/artisans/payments',
    ]) {
      const res = await fetch(`${baseUrl}${path}`);
      assert.equal(res.status, 401, `Expected 401 for unauthenticated GET ${path}`);
    }

    const orderMgrToken = signAccessToken({
      sub: 'user-order-mgr',
      email: 'orders@kottravai.test',
      roleCode: 'ORDER_MANAGER',
      permissions: getPermissionsForRole('ORDER_MANAGER'),
      clusterId: null,
    });

    for (const forbiddenPath of [
      '/api/v1/production/assignments',
      '/api/v1/production/work-logs',
      '/api/v1/artisans/attendance',
      '/api/v1/artisans/work-rates',
      '/api/v1/artisans/earnings',
      '/api/v1/artisans/payments',
    ]) {
      const res = await fetch(`${baseUrl}${forbiddenPath}`, {
        headers: { Authorization: `Bearer ${orderMgrToken}` },
      });
      assert.equal(res.status, 403, `Expected 403 for ORDER_MANAGER on ${forbiddenPath}`);
    }
  });

  void it('enforces fail-closed cluster scoping in getExecutiveAnalytics', async () => {
    const misconfiguredPrincipal = {
      clusterId: null,
      permissions: ['production:read', 'quality:read', 'artisans:read'],
    };
    const res = await getExecutiveAnalytics(misconfiguredPrincipal);
    assert.equal(res.production, undefined);
    assert.equal(res.quality, undefined);
    assert.equal(res.workforce, undefined);
    assert.equal(res.orders, undefined);
  });
});
