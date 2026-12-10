import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../../lib/prisma.js';
import { PERMISSIONS } from '../../auth/permissions.js';
import * as bomService from '../../bom/bom.service.js';
import { resolveAiClusterScope } from '../safety/permission-guard.js';
import type { ErpToolDefinition } from './tool-registry.js';

const calculateBomSchema = z.object({
  productId: z.string().trim().min(1).max(100).optional(),
  productQuery: z.string().trim().min(1).max(100).optional(),
  targetUnits: z.number().positive().max(1_000_000).optional(),
});

export const calculateBomRequirementsTool: ErpToolDefinition<typeof calculateBomSchema> = {
  name: 'calculate_bom_requirements',
  description:
    'Retrieve Bill of Materials (BOM) components for a product and calculate required raw material quantities, wastage, on-hand stock, and shortages for a target production quantity.',
  module: 'bom',
  requiredPermissions: [PERMISSIONS.PRODUCTION_READ],
  clusterScoped: false,
  inputSchema: calculateBomSchema,
  async execute(input, principal) {
    const retrievedAt = new Date().toISOString();
    const targetUnits = input.targetUnits ?? 1;
    const scope = resolveAiClusterScope(principal);

    if (!input.productId && !input.productQuery) {
      const bomItems = await bomService.listBomItems();
      const rows = bomItems.slice(0, 25).map((b) => ({
        productSku: b.product.sku,
        productName: b.product.name,
        rawMaterialSku: b.rawMaterial.sku,
        rawMaterialName: b.rawMaterial.name,
        unitOfMeasure: b.rawMaterial.unitOfMeasure,
        quantityPerUnit: b.quantityPerUnit.toString(),
        wastagePercent: b.wastagePercent.toString(),
      }));

      return {
        summary: `Found ${String(bomItems.length)} active BOM component line(s) across products.`,
        data: { totalBomItems: bomItems.length, items: rows },
        verifiedFacts: rows
          .slice(0, 15)
          .map(
            (r) =>
              `${r.productName} (${r.productSku}) requires ${r.quantityPerUnit} ${r.unitOfMeasure} of ${r.rawMaterialName} (+${r.wastagePercent}% wastage)`,
          ),
        calculatedMetrics: [`Active BOM lines: ${String(bomItems.length)}`],
        sources: [
          {
            entityType: 'BomItem',
            label: 'Bill of Materials definitions',
            module: 'bom',
            retrievedAt,
          },
        ],
        missingInformation: [],
        retrievedAt,
      };
    }

    const product = input.productId
      ? await prisma.product.findUnique({ where: { id: input.productId } })
      : await prisma.product.findFirst({
          where: {
            isActive: true,
            OR: [
              { sku: { equals: input.productQuery ?? '', mode: 'insensitive' } },
              { name: { contains: input.productQuery ?? '', mode: 'insensitive' } },
            ],
          },
        });

    if (!product) {
      return {
        summary: `No active product found matching "${input.productQuery ?? input.productId ?? ''}".`,
        data: { found: false },
        verifiedFacts: [],
        calculatedMetrics: [],
        sources: [],
        missingInformation: [
          `Product "${input.productQuery ?? input.productId ?? ''}" was not found.`,
        ],
        retrievedAt,
      };
    }

    const missingInformation: string[] = [];
    let requirements;

    if (scope.mode === 'ALL') {
      requirements = await bomService.calculateBomRequirements(
        product.id,
        new Prisma.Decimal(targetUnits),
      );
    } else if (scope.mode === 'CLUSTER') {
      const [bomItems, clusterLocations] = await Promise.all([
        prisma.bomItem.findMany({
          where: { productId: product.id, isActive: true },
          include: { rawMaterial: true },
        }),
        prisma.inventoryLocation.findMany({
          where: { clusterId: scope.clusterId, isActive: true },
          select: { id: true },
        }),
      ]);

      const materialIds = bomItems.map((b) => b.rawMaterialId);
      const locationIds = clusterLocations.map((l) => l.id);
      const stockAgg =
        materialIds.length > 0 && locationIds.length > 0
          ? await prisma.inventoryMovement.groupBy({
              by: ['rawMaterialId'],
              where: {
                itemType: 'RAW_MATERIAL',
                rawMaterialId: { in: materialIds },
                locationId: { in: locationIds },
              },
              _sum: { quantityDelta: true },
            })
          : [];

      const stockMap = new Map(
        stockAgg.map((s) => [s.rawMaterialId ?? '', s._sum.quantityDelta ?? new Prisma.Decimal(0)]),
      );

      requirements = bomItems.map((item) => {
        const onHand = stockMap.get(item.rawMaterialId) ?? new Prisma.Decimal(0);
        const calc = bomService.computeMaterialRequirement(
          new Prisma.Decimal(targetUnits),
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
    } else {
      const bomItems = await bomService.listBomItems(product.id);
      requirements = bomItems.map((item) => {
        const calc = bomService.computeMaterialRequirement(
          new Prisma.Decimal(targetUnits),
          item.quantityPerUnit,
          item.wastagePercent,
          new Prisma.Decimal(0),
        );
        return {
          rawMaterialId: item.rawMaterialId,
          sku: item.rawMaterial.sku,
          name: item.rawMaterial.name,
          unitOfMeasure: item.rawMaterial.unitOfMeasure,
          ...calc,
        };
      });
      missingInformation.push(
        'Cluster inventory could not be evaluated because no artisan cluster is assigned to your user.',
      );
    }

    if (requirements.length === 0) {
      missingInformation.push(
        `No active BOM items are defined for ${product.name} (${product.sku}).`,
      );
    }

    const shortages = requirements.filter((r) => Number(r.shortageQuantity) > 0);

    return {
      summary: `BOM check for ${String(targetUnits)} ${product.unitOfMeasure} of ${product.name} (${product.sku}): ${String(requirements.length)} raw material(s) required, ${String(shortages.length)} material shortage(s).`,
      data: {
        product: {
          id: product.id,
          sku: product.sku,
          name: product.name,
          unitOfMeasure: product.unitOfMeasure,
        },
        targetUnits,
        requirements,
        shortageCount: shortages.length,
      },
      verifiedFacts: requirements.map(
        (r) =>
          `${r.sku} (${r.name}): required=${r.requiredQuantity} ${r.unitOfMeasure}, on-hand=${r.onHandQuantity}, shortage=${r.shortageQuantity}`,
      ),
      calculatedMetrics: [
        `BOM materials required: ${String(requirements.length)}`,
        `Materials in shortage: ${String(shortages.length)}`,
      ],
      sources: [
        {
          entityType: 'BomItem',
          entityId: product.id,
          label: `BOM & stock calculation for ${product.sku}`,
          module: 'bom',
          retrievedAt,
        },
      ],
      missingInformation,
      retrievedAt,
    };
  },
};

export const bomTools = [calculateBomRequirementsTool];
