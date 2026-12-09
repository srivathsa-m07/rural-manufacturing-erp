import { Prisma } from '@prisma/client';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BadRequestError, ForbiddenError } from '../src/lib/http.js';
import { createPaymentRecord } from '../src/modules/artisans/artisans.service.js';
import {
  assertClusterAccess,
  getPermissionsForRole,
  PERMISSIONS,
} from '../src/modules/auth/permissions.js';
import { postInventoryMovementInTx } from '../src/modules/inventory/inventory.service.js';
import {
  ALLOWED_SALES_ORDER_TRANSITIONS,
  createSalesOrder,
} from '../src/modules/orders/sales-orders.service.js';
import {
  ALLOWED_PO_TRANSITIONS,
  createPurchaseOrder,
  recordGoodsReceipt,
} from '../src/modules/procurement/procurement.service.js';
import {
  ALLOWED_ASSIGNMENT_TRANSITIONS,
  ALLOWED_BATCH_TRANSITIONS,
  ALLOWED_PLAN_TRANSITIONS,
} from '../src/modules/production/production.service.js';
import { createQualityInspection } from '../src/modules/quality/quality.service.js';

void describe('ERP Business Logic & Validation Scenarios', () => {
  void it('rejects empty line items on sales orders, purchase orders, goods receipts, and payments', async () => {
    await assert.rejects(
      () => createSalesOrder({ orderNumber: 'SO-1', customerId: 'c1', items: [] }, 'actor'),
      BadRequestError,
    );

    await assert.rejects(
      () => createPurchaseOrder({ poNumber: 'PO-1', supplierId: 's1', items: [] }, 'actor'),
      BadRequestError,
    );

    await assert.rejects(
      () =>
        recordGoodsReceipt(
          { receiptNumber: 'GRN-1', purchaseOrderId: 'po1', locationId: 'loc1', items: [] },
          'actor',
        ),
      BadRequestError,
    );

    await assert.rejects(
      () =>
        createPaymentRecord(
          { paymentReference: 'PAY-1', artisanId: 'a1', earningIds: [] },
          { clusterId: null, permissions: ['cluster:read_all'] },
          'actor',
        ),
      BadRequestError,
    );
  });

  void it('rejects quality inspections where rejectedQuantity exceeds inspectedQuantity', async () => {
    await assert.rejects(
      () =>
        createQualityInspection(
          {
            inspectionNumber: 'QI-1',
            productionBatchId: 'b1',
            outcome: 'FAILED',
            inspectedQuantity: new Prisma.Decimal('10.000'),
            rejectedQuantity: new Prisma.Decimal('12.000'),
          },
          'actor',
        ),
      BadRequestError,
    );
  });

  void it('validates inventory movement item-type and direction rules', async () => {
    const fakeTx = {
      rawMaterial: { findUnique: () => Promise.resolve({ id: 'rm1', isActive: true }) },
      product: { findUnique: () => Promise.resolve({ id: 'p1', isActive: true }) },
      inventoryLocation: { findUnique: () => Promise.resolve({ id: 'loc1', isActive: true }) },
    } as never;

    await assert.rejects(
      () =>
        postInventoryMovementInTx(
          fakeTx,
          {
            movementType: 'RECEIPT',
            itemType: 'RAW_MATERIAL',
            locationId: 'loc1',
            quantityDelta: new Prisma.Decimal('5'),
          },
          'actor',
        ),
      BadRequestError,
    );

    await assert.rejects(
      () =>
        postInventoryMovementInTx(
          fakeTx,
          {
            movementType: 'RECEIPT',
            itemType: 'RAW_MATERIAL',
            rawMaterialId: 'rm1',
            locationId: 'loc1',
            quantityDelta: new Prisma.Decimal('-5'),
          },
          'actor',
        ),
      BadRequestError,
    );

    await assert.rejects(
      () =>
        postInventoryMovementInTx(
          fakeTx,
          {
            movementType: 'ISSUE',
            itemType: 'RAW_MATERIAL',
            rawMaterialId: 'rm1',
            locationId: 'loc1',
            quantityDelta: new Prisma.Decimal('5'),
          },
          'actor',
        ),
      BadRequestError,
    );
  });

  void it('enforces terminal states across orders, POs, plans, batches, and assignments', () => {
    assert.deepEqual(ALLOWED_SALES_ORDER_TRANSITIONS.FULFILLED, []);
    assert.deepEqual(ALLOWED_SALES_ORDER_TRANSITIONS.CANCELLED, []);
    assert.deepEqual(ALLOWED_PO_TRANSITIONS.RECEIVED, []);
    assert.deepEqual(ALLOWED_PO_TRANSITIONS.CANCELLED, []);
    assert.deepEqual(ALLOWED_PLAN_TRANSITIONS.COMPLETED, []);
    assert.deepEqual(ALLOWED_BATCH_TRANSITIONS.COMPLETED, []);
    assert.deepEqual(ALLOWED_ASSIGNMENT_TRANSITIONS.COMPLETED, []);
  });

  void it('enforces cluster isolation and least-privilege across all 7 provisional roles', () => {
    const roles = [
      'ORDER_MANAGER',
      'INVENTORY_PROCUREMENT',
      'PRODUCTION_COORDINATOR',
      'QUALITY_INSPECTOR',
      'ARTISAN_MANAGER',
      'ACCOUNTS_PAYMENT',
    ];

    for (const role of roles) {
      const perms = getPermissionsForRole(role);
      assert.equal(perms.includes(PERMISSIONS.CLUSTER_READ_ALL), false);
      assert.throws(() => {
        assertClusterAccess({ clusterId: 'cluster_1', permissions: perms }, 'cluster_2');
      }, ForbiddenError);
    }

    const mgmtPerms = getPermissionsForRole('MANAGEMENT');
    assert.equal(mgmtPerms.includes(PERMISSIONS.CLUSTER_READ_ALL), true);
  });
});
