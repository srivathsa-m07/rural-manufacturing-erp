import { Prisma } from '@prisma/client';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ConflictError } from '../src/lib/http.js';
import { postInventoryMovementInTx } from '../src/modules/inventory/inventory.service.js';

void describe('Priority 1-6 Critical Workflow Safeguards (Mocked Tx)', () => {
  void it('prevents negative stock on ISSUE when on-hand quantity is insufficient', async () => {
    const fakeTx = {
      rawMaterial: { findUnique: () => Promise.resolve({ id: 'rm1', isActive: true }) },
      inventoryLocation: { findUnique: () => Promise.resolve({ id: 'loc1', isActive: true }) },
      inventoryMovement: {
        aggregate: () => Promise.resolve({ _sum: { quantityDelta: new Prisma.Decimal('4.000') } }),
      },
    } as never;

    await assert.rejects(
      () =>
        postInventoryMovementInTx(
          fakeTx,
          {
            movementType: 'ISSUE',
            itemType: 'RAW_MATERIAL',
            rawMaterialId: 'rm1',
            locationId: 'loc1',
            quantityDelta: new Prisma.Decimal('-5.000'),
          },
          'actor',
        ),
      (err: unknown) => err instanceof ConflictError && err.code === 'INSUFFICIENT_STOCK',
    );
  });

  void it('allows ISSUE when on-hand stock equals or exceeds requested quantity', async () => {
    let created = false;
    const fakeTx = {
      rawMaterial: { findUnique: () => Promise.resolve({ id: 'rm1', isActive: true }) },
      inventoryLocation: { findUnique: () => Promise.resolve({ id: 'loc1', isActive: true }) },
      inventoryMovement: {
        aggregate: () => Promise.resolve({ _sum: { quantityDelta: new Prisma.Decimal('5.000') } }),
        create: () => {
          created = true;
          return Promise.resolve({
            id: 'mov1',
            movementType: 'ISSUE',
            itemType: 'RAW_MATERIAL',
            locationId: 'loc1',
            quantityDelta: new Prisma.Decimal('-5.000'),
          });
        },
      },
      auditLog: {
        create: () => Promise.resolve({ id: 'aud1' }),
      },
    } as never;

    const result = await postInventoryMovementInTx(
      fakeTx,
      {
        movementType: 'ISSUE',
        itemType: 'RAW_MATERIAL',
        rawMaterialId: 'rm1',
        locationId: 'loc1',
        quantityDelta: new Prisma.Decimal('-5.000'),
      },
      'actor',
    );
    assert.equal(created, true);
    assert.equal(result.id, 'mov1');
  });
});
