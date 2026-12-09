import { Prisma, type PurchaseOrderStatus } from '@prisma/client';
import { recordAuditLog } from '../../lib/audit.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  type PaginationParams,
} from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { postInventoryMovementInTx } from '../inventory/inventory.service.js';

export const ALLOWED_PO_TRANSITIONS: Readonly<
  Record<PurchaseOrderStatus, readonly PurchaseOrderStatus[]>
> = {
  DRAFT: ['ISSUED', 'CANCELLED'],
  ISSUED: ['PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'],
  PARTIALLY_RECEIVED: ['RECEIVED', 'CANCELLED'],
  RECEIVED: [],
  CANCELLED: [],
};

export async function listSuppliers(pagination: PaginationParams, search?: string) {
  const where: Prisma.SupplierWhereInput = search
    ? {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { code: { contains: search, mode: 'insensitive' } },
        ],
      }
    : {};

  const [items, total] = await Promise.all([
    prisma.supplier.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.supplier.count({ where }),
  ]);

  return { items, total };
}

export async function createSupplier(
  input: {
    code: string;
    name: string;
    contactName?: string;
    phone?: string;
    email?: string;
    address?: string;
  },
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const supplier = await tx.supplier.create({
      data: {
        code: input.code,
        name: input.name,
        contactName: input.contactName ?? null,
        phone: input.phone ?? null,
        email: input.email ?? null,
        address: input.address ?? null,
      },
    });
    await recordAuditLog(tx, {
      actorId,
      entityType: 'Supplier',
      entityId: supplier.id,
      action: 'CREATE',
      changes: { code: supplier.code, name: supplier.name },
    });
    return supplier;
  });
}

export async function listPurchaseOrders(
  pagination: PaginationParams,
  filters: { status?: PurchaseOrderStatus; supplierId?: string },
) {
  const where: Prisma.PurchaseOrderWhereInput = {
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.supplierId ? { supplierId: filters.supplierId } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.purchaseOrder.findMany({
      where,
      include: { supplier: true, items: { include: { rawMaterial: true } } },
      skip: pagination.skip,
      take: pagination.take,
      orderBy: { orderDate: 'desc' },
    }),
    prisma.purchaseOrder.count({ where }),
  ]);

  return { items, total };
}

export async function createPurchaseOrder(
  input: {
    poNumber: string;
    supplierId: string;
    expectedDate?: Date;
    notes?: string;
    items: Array<{
      rawMaterialId: string;
      orderedQuantity: Prisma.Decimal;
      unitCost?: Prisma.Decimal;
    }>;
  },
  actorId: string,
) {
  if (input.items.length === 0) {
    throw new BadRequestError('Purchase order must contain at least one raw material item.');
  }

  return prisma.$transaction(async (tx) => {
    const supplier = await tx.supplier.findUnique({ where: { id: input.supplierId } });
    if (!supplier || !supplier.isActive) {
      throw new BadRequestError('Referenced supplier does not exist or is inactive.');
    }

    const materialIds = [...new Set(input.items.map((i) => i.rawMaterialId))];
    const materials = await tx.rawMaterial.findMany({
      where: { id: { in: materialIds }, isActive: true },
    });
    const materialMap = new Map(materials.map((m) => [m.id, m]));

    let totalAmount = new Prisma.Decimal(0);
    const resolvedItems = input.items.map((item) => {
      const material = materialMap.get(item.rawMaterialId);
      if (!material) {
        throw new BadRequestError(
          `Raw material "${item.rawMaterialId}" does not exist or is inactive.`,
        );
      }
      const unitCost = item.unitCost ?? material.standardUnitCost;
      const lineTotal = item.orderedQuantity.mul(unitCost).toDecimalPlaces(2);
      totalAmount = totalAmount.add(lineTotal);
      return {
        rawMaterialId: item.rawMaterialId,
        orderedQuantity: item.orderedQuantity,
        unitCost,
        lineTotal,
      };
    });

    const po = await tx.purchaseOrder.create({
      data: {
        poNumber: input.poNumber,
        supplierId: input.supplierId,
        expectedDate: input.expectedDate ?? null,
        notes: input.notes ?? null,
        totalAmount,
        items: { create: resolvedItems },
      },
      include: { supplier: true, items: { include: { rawMaterial: true } } },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'PurchaseOrder',
      entityId: po.id,
      action: 'CREATE',
      changes: { poNumber: po.poNumber, totalAmount: po.totalAmount.toString() },
    });

    return po;
  });
}

export async function transitionPurchaseOrderStatus(
  id: string,
  nextStatus: PurchaseOrderStatus,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.purchaseOrder.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Purchase order not found.');
    }

    if (!ALLOWED_PO_TRANSITIONS[existing.status].includes(nextStatus)) {
      throw new ConflictError(
        `Cannot transition purchase order from ${existing.status} to ${nextStatus}.`,
        'INVALID_STATUS_TRANSITION',
      );
    }

    const updated = await tx.purchaseOrder.update({
      where: { id },
      data: { status: nextStatus },
      include: { supplier: true, items: { include: { rawMaterial: true } } },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'PurchaseOrder',
      entityId: updated.id,
      action: 'STATUS_CHANGE',
      changes: { from: existing.status, to: nextStatus },
    });

    return updated;
  });
}

export async function recordGoodsReceipt(
  input: {
    receiptNumber: string;
    purchaseOrderId: string;
    locationId: string;
    notes?: string;
    items: Array<{ purchaseOrderItemId: string; receivedQuantity: Prisma.Decimal }>;
  },
  actorId: string,
) {
  if (input.items.length === 0) {
    throw new BadRequestError('Goods receipt must contain at least one item.');
  }

  return prisma.$transaction(
    async (tx) => {
      const po = await tx.purchaseOrder.findUnique({
        where: { id: input.purchaseOrderId },
        include: { items: { include: { goodsReceiptItems: true } } },
      });
      if (!po) {
        throw new NotFoundError('Purchase order not found.');
      }
      if (po.status !== 'ISSUED' && po.status !== 'PARTIALLY_RECEIVED') {
        throw new ConflictError(
          `Cannot receive goods for purchase order in status ${po.status}.`,
          'INVALID_PO_STATUS',
        );
      }

      const poItemMap = new Map(po.items.map((item) => [item.id, item]));
      const receiptItemsData: Array<{
        purchaseOrderItemId: string;
        rawMaterialId: string;
        receivedQuantity: Prisma.Decimal;
      }> = [];

      for (const line of input.items) {
        const poItem = poItemMap.get(line.purchaseOrderItemId);
        if (!poItem) {
          throw new BadRequestError(
            `PurchaseOrderItem "${line.purchaseOrderItemId}" does not belong to this purchase order.`,
          );
        }

        const alreadyReceived = poItem.goodsReceiptItems.reduce(
          (acc, r) => acc.add(r.receivedQuantity),
          new Prisma.Decimal(0),
        );
        if (alreadyReceived.add(line.receivedQuantity).gt(poItem.orderedQuantity)) {
          throw new ConflictError(
            `Received quantity exceeds ordered quantity for item "${poItem.id}".`,
            'EXCESSIVE_RECEIPT',
          );
        }

        receiptItemsData.push({
          purchaseOrderItemId: poItem.id,
          rawMaterialId: poItem.rawMaterialId,
          receivedQuantity: line.receivedQuantity,
        });
      }

      const receipt = await tx.goodsReceipt.create({
        data: {
          receiptNumber: input.receiptNumber,
          purchaseOrderId: po.id,
          locationId: input.locationId,
          receivedById: actorId || null,
          notes: input.notes ?? null,
          items: { create: receiptItemsData },
        },
        include: { items: true },
      });

      for (const item of receiptItemsData) {
        await postInventoryMovementInTx(
          tx,
          {
            movementType: 'RECEIPT',
            itemType: 'RAW_MATERIAL',
            rawMaterialId: item.rawMaterialId,
            locationId: input.locationId,
            quantityDelta: item.receivedQuantity,
            referenceType: 'GoodsReceipt',
            referenceId: receipt.id,
          },
          actorId,
        );
      }

      const allFullyReceived = po.items.every((poItem) => {
        const prev = poItem.goodsReceiptItems.reduce(
          (acc, r) => acc.add(r.receivedQuantity),
          new Prisma.Decimal(0),
        );
        const added = input.items
          .filter((i) => i.purchaseOrderItemId === poItem.id)
          .reduce((acc, i) => acc.add(i.receivedQuantity), new Prisma.Decimal(0));
        return prev.add(added).eq(poItem.orderedQuantity);
      });

      await tx.purchaseOrder.update({
        where: { id: po.id },
        data: { status: allFullyReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED' },
      });

      await recordAuditLog(tx, {
        actorId,
        entityType: 'GoodsReceipt',
        entityId: receipt.id,
        action: 'CREATE',
        changes: { receiptNumber: receipt.receiptNumber, purchaseOrderId: po.id },
      });

      return receipt;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
