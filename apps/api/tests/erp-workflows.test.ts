import { Prisma } from '@prisma/client';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { getPermissionsForRole } from '../src/modules/auth/permissions.js';
import { signAccessToken } from '../src/modules/auth/token.js';
import { ALLOWED_SALES_ORDER_TRANSITIONS } from '../src/modules/orders/sales-orders.service.js';
import { ALLOWED_PO_TRANSITIONS } from '../src/modules/procurement/procurement.service.js';
import {
  ALLOWED_ASSIGNMENT_TRANSITIONS,
  ALLOWED_BATCH_TRANSITIONS,
  ALLOWED_PLAN_TRANSITIONS,
} from '../src/modules/production/production.service.js';

void describe('ERP Business API Security & Workflow Contracts', () => {
  let baseUrl = '';
  let closeServer: (() => Promise<void>) | undefined;

  before(async () => {
    const app = createApp();
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, () => {
        resolve(s);
      });
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${String(address.port)}`;
    closeServer = () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => {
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

  void it('blocks unauthenticated requests on all protected business endpoints', async () => {
    const endpoints = [
      '/api/v1/customers',
      '/api/v1/products',
      '/api/v1/sales-orders',
      '/api/v1/suppliers',
      '/api/v1/purchase-orders',
      '/api/v1/inventory/stock',
      '/api/v1/production/plans',
      '/api/v1/quality/inspections',
      '/api/v1/artisans',
      '/api/v1/dashboard/summary',
    ];

    for (const path of endpoints) {
      const res = await fetch(`${baseUrl}${path}`);
      assert.equal(res.status, 401, `Expected 401 on ${path}`);
    }
  });

  void it('enforces RBAC permissions on business endpoints (403 Forbidden)', async () => {
    const orderManagerToken = signAccessToken({
      sub: 'user_order',
      email: 'orders@example.test',
      roleCode: 'ORDER_MANAGER',
      permissions: getPermissionsForRole('ORDER_MANAGER'),
      clusterId: 'cluster_a',
    });

    const inventoryRes = await fetch(`${baseUrl}/api/v1/inventory/movements`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${orderManagerToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(inventoryRes.status, 403);

    const paymentRes = await fetch(`${baseUrl}/api/v1/artisans/payments`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${orderManagerToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(paymentRes.status, 403);
  });

  void it('enforces controlled status transitions for orders, procurement, and batches', () => {
    assert.equal(ALLOWED_SALES_ORDER_TRANSITIONS.DRAFT.includes('CONFIRMED'), true);
    assert.equal(ALLOWED_SALES_ORDER_TRANSITIONS.FULFILLED.length, 0);

    assert.equal(ALLOWED_PO_TRANSITIONS.DRAFT.includes('ISSUED'), true);
    assert.equal(ALLOWED_PO_TRANSITIONS.RECEIVED.length, 0);

    assert.equal(ALLOWED_BATCH_TRANSITIONS.PLANNED.includes('IN_PROGRESS'), true);
    assert.equal(ALLOWED_BATCH_TRANSITIONS.COMPLETED.length, 0);

    assert.equal(ALLOWED_PLAN_TRANSITIONS.DRAFT.includes('SCHEDULED'), true);
    assert.equal(ALLOWED_PLAN_TRANSITIONS.COMPLETED.length, 0);

    assert.equal(ALLOWED_ASSIGNMENT_TRANSITIONS.ASSIGNED.includes('IN_PROGRESS'), true);
    assert.equal(ALLOWED_ASSIGNMENT_TRANSITIONS.COMPLETED.length, 0);
  });

  void it('preserves exact decimal arithmetic for monetary calculations', () => {
    const qty = new Prisma.Decimal('12.500');
    const rate = new Prisma.Decimal('145.2500');
    const total = qty.mul(rate).toDecimalPlaces(2);
    assert.equal(total.toString(), '1815.63');
  });
});
