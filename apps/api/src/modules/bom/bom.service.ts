import { Prisma } from '@prisma/client';
import { recordAuditLog } from '../../lib/audit.js';
import { BadRequestError } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';

export function computeMaterialRequirement(
  targetUnits: Prisma.Decimal,
  quantityPerUnit: Prisma.Decimal,
  wastagePercent: Prisma.Decimal,
  onHand: Prisma.Decimal,
): { requiredQuantity: string; onHandQuantity: string; shortageQuantity: string } {
  const wastageMultiplier = new Prisma.Decimal(1).add(wastagePercent.div(100));
  const required = targetUnits.mul(quantityPerUnit).mul(wastageMultiplier).toDecimalPlaces(3);
  const diff = required.sub(onHand);
  const shortage = diff.gt(0) ? diff.toDecimalPlaces(3) : new Prisma.Decimal(0);
  return {
    requiredQuantity: required.toString(),
    onHandQuantity: onHand.toDecimalPlaces(3).toString(),
    shortageQuantity: shortage.toString(),
  };
}

export async function listBomItems(productId?: string) {
  return prisma.bomItem.findMany({
    where: {
      isActive: true,
      ...(productId ? { productId } : {}),
    },
    include: { product: true, rawMaterial: true },
    orderBy: { createdAt: 'desc' },
  });
}

export async function createBomItem(
  input: {
    productId: string;
    rawMaterialId: string;
    quantityPerUnit: Prisma.Decimal;
    wastagePercent: Prisma.Decimal;
  },
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const [product, rawMaterial] = await Promise.all([
      tx.product.findUnique({ where: { id: input.productId } }),
      tx.rawMaterial.findUnique({ where: { id: input.rawMaterialId } }),
    ]);
    if (!product || !product.isActive) {
      throw new BadRequestError('Referenced product does not exist or is inactive.');
    }
    if (!rawMaterial || !rawMaterial.isActive) {
      throw new BadRequestError('Referenced raw material does not exist or is inactive.');
    }

    const item = await tx.bomItem.create({
      data: {
        productId: input.productId,
        rawMaterialId: input.rawMaterialId,
        quantityPerUnit: input.quantityPerUnit,
        wastagePercent: input.wastagePercent,
      },
      include: { product: true, rawMaterial: true },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'BomItem',
      entityId: item.id,
      action: 'CREATE',
      changes: {
        productId: item.productId,
        rawMaterialId: item.rawMaterialId,
        quantityPerUnit: item.quantityPerUnit.toString(),
      },
    });

    return item;
  });
}

export async function calculateBomRequirements(productId: string, targetUnits: Prisma.Decimal) {
  const bomItems = await prisma.bomItem.findMany({
    where: { productId, isActive: true },
    include: { rawMaterial: true },
  });

  const materialIds = bomItems.map((b) => b.rawMaterialId);
  const stockAgg = await prisma.inventoryMovement.groupBy({
    by: ['rawMaterialId'],
    where: {
      itemType: 'RAW_MATERIAL',
      rawMaterialId: { in: materialIds },
    },
    _sum: { quantityDelta: true },
  });

  const stockMap = new Map(
    stockAgg.map((s) => [s.rawMaterialId ?? '', s._sum.quantityDelta ?? new Prisma.Decimal(0)]),
  );

  return bomItems.map((item) => {
    const onHand = stockMap.get(item.rawMaterialId) ?? new Prisma.Decimal(0);
    const calc = computeMaterialRequirement(
      targetUnits,
      item.quantityPerUnit,
      item.wastagePercent,
      onHand,
    );
    return {
      rawMaterialId: item.rawMaterialId,
      sku: item.rawMaterial.sku,
      name: item.rawMaterial.name,
      unitOfMeasure: item.rawMaterial.unitOfMeasure,
      ...calc,
    };
  });
}
