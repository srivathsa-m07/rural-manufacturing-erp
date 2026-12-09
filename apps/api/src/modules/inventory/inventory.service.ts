import { Prisma, type InventoryItemType, type InventoryMovementType } from '@prisma/client';
import { recordAuditLog } from '../../lib/audit.js';
import { BadRequestError, ConflictError, type PaginationParams } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';

export interface PostInventoryMovementInput {
  movementType: InventoryMovementType;
  itemType: InventoryItemType;
  rawMaterialId?: string;
  productId?: string;
  locationId: string;
  quantityDelta: Prisma.Decimal;
  referenceType?: string;
  referenceId?: string;
  notes?: string;
}

export async function postInventoryMovementInTx(
  tx: Prisma.TransactionClient,
  input: PostInventoryMovementInput,
  actorId: string,
) {
  if (input.itemType === 'RAW_MATERIAL') {
    if (!input.rawMaterialId || input.productId) {
      throw new BadRequestError('RAW_MATERIAL movement requires rawMaterialId and no productId.');
    }
    const rm = await tx.rawMaterial.findUnique({ where: { id: input.rawMaterialId } });
    if (!rm || !rm.isActive) {
      throw new BadRequestError('Referenced raw material does not exist or is inactive.');
    }
  } else {
    if (!input.productId || input.rawMaterialId) {
      throw new BadRequestError(
        'FINISHED_PRODUCT movement requires productId and no rawMaterialId.',
      );
    }
    const prod = await tx.product.findUnique({ where: { id: input.productId } });
    if (!prod || !prod.isActive) {
      throw new BadRequestError('Referenced product does not exist or is inactive.');
    }
  }

  const location = await tx.inventoryLocation.findUnique({ where: { id: input.locationId } });
  if (!location || !location.isActive) {
    throw new BadRequestError('Referenced inventory location does not exist or is inactive.');
  }

  if (input.movementType === 'RECEIPT' && input.quantityDelta.lte(0)) {
    throw new BadRequestError('RECEIPT movement must have a positive quantityDelta.');
  }
  if (input.movementType === 'ISSUE' && input.quantityDelta.gte(0)) {
    throw new BadRequestError('ISSUE movement must have a negative quantityDelta.');
  }
  if (input.movementType === 'ADJUSTMENT' && input.quantityDelta.isZero()) {
    throw new BadRequestError('ADJUSTMENT movement cannot have zero quantityDelta.');
  }

  if (input.quantityDelta.lt(0)) {
    const agg = await tx.inventoryMovement.aggregate({
      where: {
        itemType: input.itemType,
        locationId: input.locationId,
        ...(input.rawMaterialId ? { rawMaterialId: input.rawMaterialId } : {}),
        ...(input.productId ? { productId: input.productId } : {}),
      },
      _sum: { quantityDelta: true },
    });
    const currentStock = agg._sum.quantityDelta ?? new Prisma.Decimal(0);
    if (currentStock.add(input.quantityDelta).lt(0)) {
      throw new ConflictError(
        'Insufficient stock at the specified inventory location.',
        'INSUFFICIENT_STOCK',
      );
    }
  }

  const movement = await tx.inventoryMovement.create({
    data: {
      movementType: input.movementType,
      itemType: input.itemType,
      rawMaterialId: input.rawMaterialId ?? null,
      productId: input.productId ?? null,
      locationId: input.locationId,
      quantityDelta: input.quantityDelta,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      notes: input.notes ?? null,
      recordedById: actorId || null,
    },
  });

  await recordAuditLog(tx, {
    actorId,
    entityType: 'InventoryMovement',
    entityId: movement.id,
    action: 'CREATE',
    changes: {
      movementType: movement.movementType,
      itemType: movement.itemType,
      locationId: movement.locationId,
      quantityDelta: movement.quantityDelta.toString(),
    },
  });

  return movement;
}

export async function recordInventoryMovement(input: PostInventoryMovementInput, actorId: string) {
  return prisma.$transaction((tx) => postInventoryMovementInTx(tx, input, actorId), {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  });
}

export async function listInventoryMovements(
  pagination: PaginationParams,
  filters: {
    itemType?: InventoryItemType;
    locationId?: string;
    rawMaterialId?: string;
    productId?: string;
  },
) {
  const where: Prisma.InventoryMovementWhereInput = {
    ...(filters.itemType ? { itemType: filters.itemType } : {}),
    ...(filters.locationId ? { locationId: filters.locationId } : {}),
    ...(filters.rawMaterialId ? { rawMaterialId: filters.rawMaterialId } : {}),
    ...(filters.productId ? { productId: filters.productId } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.inventoryMovement.findMany({
      where,
      include: { rawMaterial: true, product: true, location: true },
      skip: pagination.skip,
      take: pagination.take,
      orderBy: { occurredAt: 'desc' },
    }),
    prisma.inventoryMovement.count({ where }),
  ]);

  return { items, total };
}

export async function getStockSummary(filters: {
  itemType?: InventoryItemType;
  locationId?: string;
}) {
  const grouped = await prisma.inventoryMovement.groupBy({
    by: ['itemType', 'rawMaterialId', 'productId', 'locationId'],
    where: {
      ...(filters.itemType ? { itemType: filters.itemType } : {}),
      ...(filters.locationId ? { locationId: filters.locationId } : {}),
    },
    _sum: { quantityDelta: true },
  });

  return grouped.map((row) => ({
    itemType: row.itemType,
    rawMaterialId: row.rawMaterialId,
    productId: row.productId,
    locationId: row.locationId,
    onHandQuantity: (row._sum.quantityDelta ?? new Prisma.Decimal(0)).toString(),
  }));
}

export async function listRawMaterials() {
  return prisma.rawMaterial.findMany({
    where: { isActive: true },
    orderBy: { name: 'asc' },
  });
}

export async function createRawMaterial(
  input: {
    sku: string;
    name: string;
    unitOfMeasure: string;
    standardUnitCost: Prisma.Decimal;
    reorderThreshold?: Prisma.Decimal;
  },
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const material = await tx.rawMaterial.create({
      data: {
        sku: input.sku,
        name: input.name,
        unitOfMeasure: input.unitOfMeasure,
        standardUnitCost: input.standardUnitCost,
        reorderThreshold: input.reorderThreshold ?? null,
      },
    });
    await recordAuditLog(tx, {
      actorId,
      entityType: 'RawMaterial',
      entityId: material.id,
      action: 'CREATE',
      changes: { sku: material.sku, name: material.name },
    });
    return material;
  });
}

export async function transferStock(
  input: {
    itemType: InventoryItemType;
    rawMaterialId?: string;
    productId?: string;
    fromLocationId: string;
    toLocationId: string;
    quantity: Prisma.Decimal;
    notes?: string;
  },
  actorId: string,
) {
  if (input.fromLocationId === input.toLocationId) {
    throw new BadRequestError('Source and destination locations must be different.');
  }

  return prisma.$transaction(
    async (tx) => {
      const issue = await postInventoryMovementInTx(
        tx,
        {
          movementType: 'ISSUE',
          itemType: input.itemType,
          ...(input.rawMaterialId ? { rawMaterialId: input.rawMaterialId } : {}),
          ...(input.productId ? { productId: input.productId } : {}),
          locationId: input.fromLocationId,
          quantityDelta: input.quantity.neg(),
          referenceType: 'StockTransfer',
          ...(input.notes ? { notes: input.notes } : {}),
        },
        actorId,
      );

      const receipt = await postInventoryMovementInTx(
        tx,
        {
          movementType: 'RECEIPT',
          itemType: input.itemType,
          ...(input.rawMaterialId ? { rawMaterialId: input.rawMaterialId } : {}),
          ...(input.productId ? { productId: input.productId } : {}),
          locationId: input.toLocationId,
          quantityDelta: input.quantity,
          referenceType: 'StockTransfer',
          referenceId: issue.id,
          ...(input.notes ? { notes: input.notes } : {}),
        },
        actorId,
      );

      return { issue, receipt };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
