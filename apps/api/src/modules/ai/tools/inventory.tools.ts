import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../../lib/prisma.js';
import { PERMISSIONS } from '../../auth/permissions.js';
import * as inventoryService from '../../inventory/inventory.service.js';
import { resolveAiClusterScope } from '../safety/permission-guard.js';
import { sanitizeUntrustedText, type ErpToolDefinition } from './tool-registry.js';

const ITEM_TYPES = ['RAW_MATERIAL', 'FINISHED_PRODUCT'] as const;
const MOVEMENT_TYPES = ['RECEIPT', 'ISSUE', 'ADJUSTMENT'] as const;

const inventoryBalanceSchema = z.object({
  itemType: z.enum(ITEM_TYPES).optional(),
  search: z.string().trim().min(1).max(100).optional(),
  locationCode: z.string().trim().min(1).max(50).optional(),
});

const reorderAlertsSchema = z.object({
  includeAllMaterials: z.boolean().optional(),
});

const movementHistorySchema = z.object({
  itemType: z.enum(ITEM_TYPES).optional(),
  movementType: z.enum(MOVEMENT_TYPES).optional(),
  limit: z.number().int().min(1).max(25).optional(),
});

async function getScopedLocations(
  principal: Parameters<typeof resolveAiClusterScope>[0],
  locationCode?: string,
) {
  const scope = resolveAiClusterScope(principal);
  if (scope.mode === 'DENIED') {
    return [];
  }

  return prisma.inventoryLocation.findMany({
    where: {
      isActive: true,
      ...(scope.mode === 'CLUSTER' ? { clusterId: scope.clusterId } : {}),
      ...(locationCode ? { code: { equals: locationCode, mode: 'insensitive' } } : {}),
    },
    include: { cluster: true },
    orderBy: { name: 'asc' },
  });
}

export const getInventoryBalanceTool: ErpToolDefinition<typeof inventoryBalanceSchema> = {
  name: 'get_inventory_balance',
  description:
    'Check derived on-hand inventory stock quantities for raw materials and finished products across authorized locations.',
  module: 'inventory',
  requiredPermissions: [PERMISSIONS.INVENTORY_READ],
  clusterScoped: true,
  inputSchema: inventoryBalanceSchema,
  async execute(input, principal) {
    const retrievedAt = new Date().toISOString();
    const locations = await getScopedLocations(principal, input.locationCode);
    if (locations.length === 0) {
      return {
        summary: 'No authorized inventory locations were found for your scope.',
        data: { rows: [] },
        verifiedFacts: [],
        calculatedMetrics: ['Authorized inventory locations: 0'],
        sources: [],
        missingInformation: ['No active inventory locations matched your cluster scope or filter.'],
        retrievedAt,
      };
    }

    const locationMap = new Map(locations.map((l) => [l.id, l]));
    const locationIds = locations.map((l) => l.id);

    const grouped = await prisma.inventoryMovement.groupBy({
      by: ['itemType', 'rawMaterialId', 'productId', 'locationId'],
      where: {
        locationId: { in: locationIds },
        ...(input.itemType ? { itemType: input.itemType } : {}),
      },
      _sum: { quantityDelta: true },
    });

    const [rawMaterials, products] = await Promise.all([
      inventoryService.listRawMaterials(),
      prisma.product.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } }),
    ]);
    const rmMap = new Map(rawMaterials.map((r) => [r.id, r]));
    const prodMap = new Map(products.map((p) => [p.id, p]));

    const searchLower = input.search?.toLowerCase();
    const rows = grouped
      .map((row) => {
        const loc = locationMap.get(row.locationId);
        const rm = row.rawMaterialId ? rmMap.get(row.rawMaterialId) : undefined;
        const prod = row.productId ? prodMap.get(row.productId) : undefined;
        const itemName = rm?.name ?? prod?.name ?? 'Unknown item';
        const sku = rm?.sku ?? prod?.sku ?? '-';
        const unit = rm?.unitOfMeasure ?? prod?.unitOfMeasure ?? '';
        const onHand = (row._sum.quantityDelta ?? new Prisma.Decimal(0)).toString();
        return {
          itemType: row.itemType,
          sku,
          itemName,
          unitOfMeasure: unit,
          locationCode: loc?.code ?? row.locationId,
          locationName: loc?.name ?? row.locationId,
          onHandQuantity: onHand,
        };
      })
      .filter((r) => {
        if (!searchLower) return true;
        return (
          r.itemName.toLowerCase().includes(searchLower) ||
          r.sku.toLowerCase().includes(searchLower) ||
          r.locationName.toLowerCase().includes(searchLower)
        );
      });

    return {
      summary: `Retrieved ${String(rows.length)} derived stock balance row(s) across ${String(locations.length)} authorized location(s).`,
      data: {
        locationCount: locations.length,
        rows: rows.slice(0, 30),
      },
      verifiedFacts: rows
        .slice(0, 15)
        .map(
          (r) =>
            `${r.sku} ${r.itemName} at ${r.locationName} (${r.locationCode}): ${r.onHandQuantity} ${r.unitOfMeasure}`,
        ),
      calculatedMetrics: [`Stock balance rows: ${String(rows.length)}`],
      sources: [
        {
          entityType: 'InventoryMovement',
          label: 'Derived stock balances by item & location',
          module: 'inventory',
          retrievedAt,
        },
      ],
      missingInformation: [],
      retrievedAt,
    };
  },
};

export const getReorderAlertsTool: ErpToolDefinition<typeof reorderAlertsSchema> = {
  name: 'get_reorder_alerts',
  description:
    'Check raw materials that are at or below their configured reorder thresholds within authorized inventory locations.',
  module: 'inventory',
  requiredPermissions: [PERMISSIONS.INVENTORY_READ],
  clusterScoped: true,
  inputSchema: reorderAlertsSchema,
  async execute(input, principal) {
    const retrievedAt = new Date().toISOString();
    const locations = await getScopedLocations(principal);
    if (locations.length === 0) {
      return {
        summary: 'No authorized inventory locations found to evaluate reorder alerts.',
        data: { alerts: [] },
        verifiedFacts: [],
        calculatedMetrics: ['Materials below reorder threshold: 0'],
        sources: [],
        missingInformation: ['No active inventory locations exist in your cluster scope.'],
        retrievedAt,
      };
    }

    const locationIds = locations.map((l) => l.id);
    const [groupedStock, materials] = await Promise.all([
      prisma.inventoryMovement.groupBy({
        by: ['rawMaterialId'],
        where: { itemType: 'RAW_MATERIAL', locationId: { in: locationIds } },
        _sum: { quantityDelta: true },
      }),
      inventoryService.listRawMaterials(),
    ]);

    const onHandByMaterial = new Map<string, number>();
    for (const row of groupedStock) {
      if (row.rawMaterialId) {
        onHandByMaterial.set(
          row.rawMaterialId,
          Number(row._sum.quantityDelta ?? new Prisma.Decimal(0)),
        );
      }
    }

    const alerts = materials
      .map((m) => {
        const onHand = onHandByMaterial.get(m.id) ?? 0;
        const threshold = Number(m.reorderThreshold ?? 0);
        return {
          rawMaterialId: m.id,
          sku: m.sku,
          name: m.name,
          unitOfMeasure: m.unitOfMeasure,
          onHand,
          reorderThreshold: threshold,
          shortfall: Math.max(0, threshold - onHand),
        };
      })
      .filter((a) => a.reorderThreshold > 0 && a.onHand <= a.reorderThreshold);

    const noThresholdCount = materials.filter((m) => m.reorderThreshold === null).length;
    const missingInformation =
      noThresholdCount > 0
        ? [
            `${String(noThresholdCount)} active raw material(s) have no reorderThreshold configured.`,
          ]
        : [];

    return {
      summary: `Found ${String(alerts.length)} raw material(s) at or below configured reorder thresholds across ${String(locations.length)} authorized location(s).`,
      data: {
        alertCount: alerts.length,
        alerts,
        ...(input.includeAllMaterials ? { totalActiveMaterials: materials.length } : {}),
      },
      verifiedFacts: alerts.map(
        (a) =>
          `${a.sku} (${a.name}): on-hand=${String(a.onHand)} ${a.unitOfMeasure}, threshold=${String(a.reorderThreshold)}, shortfall=${String(a.shortfall)}`,
      ),
      calculatedMetrics: [
        `Materials below reorder threshold: ${String(alerts.length)}`,
        `Total active raw materials checked: ${String(materials.length)}`,
      ],
      sources: [
        {
          entityType: 'RawMaterial',
          label: 'Inventory reorder alerts vs raw material thresholds',
          module: 'inventory',
          retrievedAt,
        },
      ],
      missingInformation,
      retrievedAt,
    };
  },
};

export const getStockMovementHistoryTool: ErpToolDefinition<typeof movementHistorySchema> = {
  name: 'get_stock_movement_history',
  description:
    'Retrieve recent inventory movement ledger entries (RECEIPT, ISSUE, ADJUSTMENT) across authorized locations.',
  module: 'inventory',
  requiredPermissions: [PERMISSIONS.INVENTORY_READ],
  clusterScoped: true,
  inputSchema: movementHistorySchema,
  async execute(input, principal) {
    const retrievedAt = new Date().toISOString();
    const limit = input.limit ?? 15;
    const locations = await getScopedLocations(principal);
    if (locations.length === 0) {
      return {
        summary: 'No authorized inventory locations found for movement history.',
        data: { movements: [] },
        verifiedFacts: [],
        calculatedMetrics: ['Inventory movements returned: 0'],
        sources: [],
        missingInformation: ['No active inventory locations exist in your cluster scope.'],
        retrievedAt,
      };
    }

    const where: Prisma.InventoryMovementWhereInput = {
      locationId: { in: locations.map((l) => l.id) },
      ...(input.itemType ? { itemType: input.itemType } : {}),
      ...(input.movementType ? { movementType: input.movementType } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.inventoryMovement.findMany({
        where,
        include: { rawMaterial: true, product: true, location: true },
        orderBy: { occurredAt: 'desc' },
        take: limit,
      }),
      prisma.inventoryMovement.count({ where }),
    ]);

    const movements = items.map((m) => ({
      id: m.id,
      movementType: m.movementType,
      itemType: m.itemType,
      itemName: m.rawMaterial?.name ?? m.product?.name ?? '-',
      sku: m.rawMaterial?.sku ?? m.product?.sku ?? '-',
      locationName: m.location.name,
      quantityDelta: m.quantityDelta.toString(),
      referenceType: m.referenceType,
      occurredAt: m.occurredAt.toISOString(),
      notes: sanitizeUntrustedText(m.notes),
    }));

    return {
      summary: `Found ${String(total)} authorized inventory movement(s); showing the latest ${String(movements.length)}.`,
      data: { total, movements },
      verifiedFacts: movements.map(
        (m) =>
          `${m.occurredAt.slice(0, 10)} ${m.movementType} ${m.sku} (${m.itemName}) delta=${m.quantityDelta} at ${m.locationName}`,
      ),
      calculatedMetrics: [`Total matching movements: ${String(total)}`],
      sources: [
        {
          entityType: 'InventoryMovement',
          label: 'Inventory movement ledger',
          module: 'inventory',
          retrievedAt,
        },
      ],
      missingInformation: [],
      retrievedAt,
    };
  },
};

export const inventoryTools = [
  getInventoryBalanceTool,
  getReorderAlertsTool,
  getStockMovementHistoryTool,
];
