import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../../lib/prisma.js';
import { PERMISSIONS } from '../../auth/permissions.js';
import * as procurementService from '../../procurement/procurement.service.js';
import { resolveAiClusterScope } from '../safety/permission-guard.js';
import type { ErpToolDefinition } from './tool-registry.js';

const PO_STATUSES = ['DRAFT', 'ISSUED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'] as const;

const poSummarySchema = z.object({
  status: z.enum(PO_STATUSES).optional(),
  supplierQuery: z.string().trim().min(1).max(100).optional(),
  limit: z.number().int().min(1).max(20).optional(),
});

export const getPurchaseOrderSummaryTool: ErpToolDefinition<typeof poSummarySchema> = {
  name: 'get_purchase_order_summary',
  description:
    'Retrieve purchase order counts by status, overdue POs, supplier details, and recent goods receipt activity.',
  module: 'procurement',
  requiredPermissions: [PERMISSIONS.PROCUREMENT_READ],
  clusterScoped: false,
  inputSchema: poSummarySchema,
  async execute(input, principal) {
    const retrievedAt = new Date().toISOString();
    const limit = input.limit ?? 10;
    const scope = resolveAiClusterScope(principal);
    const now = new Date();

    const [statusGroups, supplierCount] = await Promise.all([
      prisma.purchaseOrder.groupBy({
        by: ['status'],
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),
      prisma.supplier.count({ where: { isActive: true } }),
    ]);

    const poWhere: Prisma.PurchaseOrderWhereInput = {
      ...(input.status ? { status: input.status } : {}),
      ...(input.supplierQuery
        ? { supplier: { name: { contains: input.supplierQuery, mode: 'insensitive' } } }
        : {}),
    };

    const [pos, totalMatching] = input.supplierQuery
      ? await Promise.all([
          prisma.purchaseOrder.findMany({
            where: poWhere,
            include: { supplier: true, items: { include: { rawMaterial: true } } },
            orderBy: { orderDate: 'desc' },
            take: limit,
          }),
          prisma.purchaseOrder.count({ where: poWhere }),
        ])
      : await procurementService
          .listPurchaseOrders(
            { page: 1, pageSize: limit, skip: 0, take: limit },
            { ...(input.status ? { status: input.status } : {}) },
          )
          .then((r) => [r.items, r.total] as const);

    const overduePoCount = await prisma.purchaseOrder.count({
      where: {
        status: { in: ['DRAFT', 'ISSUED', 'PARTIALLY_RECEIVED'] },
        expectedDate: { lt: now },
      },
    });

    const goodsReceiptCount =
      scope.mode === 'DENIED'
        ? null
        : await prisma.goodsReceipt.count({
            where: scope.mode === 'CLUSTER' ? { location: { clusterId: scope.clusterId } } : {},
          });

    const serializedPos = pos.map((po) => ({
      id: po.id,
      poNumber: po.poNumber,
      status: po.status,
      supplierName: po.supplier.name,
      totalAmount: po.totalAmount.toString(),
      orderDate: po.orderDate.toISOString(),
      expectedDate: po.expectedDate ? po.expectedDate.toISOString() : null,
      itemCount: po.items.length,
    }));

    const totalPos = statusGroups.reduce((s, g) => s + g._count._all, 0);
    const missingInformation: string[] = [];
    if (scope.mode !== 'ALL') {
      missingInformation.push(
        'Note: PurchaseOrder and Supplier records are organization-wide in the current schema.',
      );
    }

    return {
      summary: `Found ${String(totalPos)} total purchase order(s) across ${String(supplierCount)} active supplier(s); ${String(overduePoCount)} open PO(s) are past expectedDate.`,
      data: {
        totalPurchaseOrders: totalPos,
        totalMatching,
        activeSupplierCount: supplierCount,
        overduePoCount,
        ...(goodsReceiptCount !== null ? { goodsReceiptCount } : {}),
        byStatus: statusGroups.map((g) => ({
          status: g.status,
          count: g._count._all,
          totalAmount: (g._sum.totalAmount ?? new Prisma.Decimal(0)).toString(),
        })),
        purchaseOrders: serializedPos,
      },
      verifiedFacts: serializedPos.map(
        (po) =>
          `PO ${po.poNumber} (${po.supplierName}): ${po.status}, INR ${po.totalAmount}, items=${String(po.itemCount)}${po.expectedDate ? `, expected=${po.expectedDate.slice(0, 10)}` : ''}`,
      ),
      calculatedMetrics: [
        ...statusGroups.map(
          (g) =>
            `${g.status}: ${String(g._count._all)} PO(s), INR ${(g._sum.totalAmount ?? new Prisma.Decimal(0)).toString()}`,
        ),
        `Overdue open POs: ${String(overduePoCount)}`,
      ],
      sources: [
        {
          entityType: 'PurchaseOrder',
          label: 'Purchase orders & suppliers',
          module: 'procurement',
          retrievedAt,
        },
      ],
      missingInformation,
      retrievedAt,
    };
  },
};

export const procurementTools = [getPurchaseOrderSummaryTool];
