import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../../lib/prisma.js';
import { PERMISSIONS } from '../../auth/permissions.js';
import { hasAiPermission, resolveAiClusterScope } from '../safety/permission-guard.js';
import type { ErpToolDefinition } from './tool-registry.js';

const PAYMENT_STATUSES = ['PENDING', 'PROCESSED', 'FAILED', 'CANCELLED'] as const;

const paymentSummarySchema = z.object({
  status: z.enum(PAYMENT_STATUSES).optional(),
  limit: z.number().int().min(1).max(20).optional(),
});

const searchErpSchema = z.object({
  query: z.string().trim().min(1).max(100),
  limit: z.number().int().min(1).max(10).optional(),
});

export const getPaymentSummaryTool: ErpToolDefinition<typeof paymentSummarySchema> = {
  name: 'get_payment_summary',
  description:
    'Retrieve artisan payout records, unpaid earning liabilities, and authorized financial totals (sales/procurement totals only if permitted).',
  module: 'payments',
  requiredPermissions: [PERMISSIONS.PAYMENTS_READ],
  clusterScoped: true,
  inputSchema: paymentSummarySchema,
  async execute(input, principal) {
    const retrievedAt = new Date().toISOString();
    const limit = input.limit ?? 10;
    const scope = resolveAiClusterScope(principal);
    if (scope.mode === 'DENIED') {
      return {
        summary: 'Cluster assignment or cluster:read_all is required for payment summary.',
        data: { payments: [] },
        verifiedFacts: [],
        calculatedMetrics: [],
        sources: [],
        missingInformation: [
          'Payment records require an assigned artisan cluster or cluster:read_all permission.',
        ],
        retrievedAt,
      };
    }

    const artisanFilter: Prisma.ArtisanWhereInput =
      scope.mode === 'CLUSTER' ? { clusterId: scope.clusterId } : {};

    const [paymentGroups, unpaidAgg, recentPayments] = await Promise.all([
      prisma.paymentRecord.groupBy({
        by: ['status'],
        where: { artisan: artisanFilter },
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),
      prisma.artisanEarning.aggregate({
        where: {
          status: { in: ['PENDING', 'APPROVED'] },
          artisan: artisanFilter,
        },
        _count: { _all: true },
        _sum: { grossAmount: true },
      }),
      prisma.paymentRecord.findMany({
        where: {
          artisan: artisanFilter,
          ...(input.status ? { status: input.status } : {}),
        },
        include: { artisan: true },
        orderBy: { createdAt: 'desc' },
        take: limit,
      }),
    ]);

    const extraFinance: Record<string, string | number> = {};
    const extraMetrics: string[] = [];

    if (hasAiPermission(principal, PERMISSIONS.ORDERS_READ)) {
      const sales = await prisma.salesOrder.aggregate({
        where: { status: { not: 'CANCELLED' } },
        _sum: { totalAmount: true },
        _count: { _all: true },
      });
      const salesTotal = (sales._sum.totalAmount ?? new Prisma.Decimal(0)).toString();
      extraFinance.salesTotal = salesTotal;
      extraFinance.salesOrderCount = sales._count._all;
      extraMetrics.push(`Sales total (org-wide, non-cancelled): INR ${salesTotal}`);
    }

    if (hasAiPermission(principal, PERMISSIONS.PROCUREMENT_READ)) {
      const purchases = await prisma.purchaseOrder.aggregate({
        where: { status: { not: 'CANCELLED' } },
        _sum: { totalAmount: true },
        _count: { _all: true },
      });
      const procurementTotal = (purchases._sum.totalAmount ?? new Prisma.Decimal(0)).toString();
      extraFinance.procurementTotal = procurementTotal;
      extraFinance.purchaseOrderCount = purchases._count._all;
      extraMetrics.push(`Procurement total (org-wide, non-cancelled): INR ${procurementTotal}`);
    }

    const serialized = recentPayments.map((p) => ({
      id: p.id,
      paymentReference: p.paymentReference,
      artisanCode: p.artisan.artisanCode,
      artisanName: p.artisan.fullName,
      totalAmount: p.totalAmount.toString(),
      currency: p.currency,
      status: p.status,
      paidAt: p.paidAt ? p.paidAt.toISOString() : null,
    }));

    const unpaidTotal = (unpaidAgg._sum.grossAmount ?? new Prisma.Decimal(0)).toString();

    return {
      summary: `Unpaid artisan earnings in scope: ${String(unpaidAgg._count._all)} record(s) totaling INR ${unpaidTotal}; ${String(serialized.length)} recent payment record(s) retrieved.`,
      data: {
        currency: 'INR',
        unpaidEarningsCount: unpaidAgg._count._all,
        unpaidArtisanEarnings: unpaidTotal,
        byPaymentStatus: paymentGroups.map((g) => ({
          status: g.status,
          count: g._count._all,
          totalAmount: (g._sum.totalAmount ?? new Prisma.Decimal(0)).toString(),
        })),
        payments: serialized,
        ...extraFinance,
      },
      verifiedFacts: serialized.map(
        (p) =>
          `Payment ${p.paymentReference} (${p.artisanName}): ${p.status}, ${p.currency} ${p.totalAmount}`,
      ),
      calculatedMetrics: [
        `Unpaid artisan earnings: ${String(unpaidAgg._count._all)} record(s), INR ${unpaidTotal}`,
        ...paymentGroups.map(
          (g) =>
            `${g.status} payments: ${String(g._count._all)}, INR ${(g._sum.totalAmount ?? new Prisma.Decimal(0)).toString()}`,
        ),
        ...extraMetrics,
      ],
      sources: [
        {
          entityType: 'PaymentRecord',
          label:
            scope.mode === 'CLUSTER'
              ? `Payment records & unpaid earnings (cluster ${scope.clusterId})`
              : 'Payment records & unpaid earnings (all clusters)',
          module: 'payments',
          retrievedAt,
        },
      ],
      missingInformation: [],
      retrievedAt,
    };
  },
};

export const searchErpRecordsTool: ErpToolDefinition<typeof searchErpSchema> = {
  name: 'search_erp_records',
  description:
    'Search across authorized ERP entities (customers, products, sales orders, suppliers, purchase orders, raw materials, production batches, artisans) using a keyword or reference number.',
  module: 'search',
  requiredPermissions: [],
  clusterScoped: false,
  inputSchema: searchErpSchema,
  async execute(input, principal) {
    const retrievedAt = new Date().toISOString();
    const q = input.query;
    const take = input.limit ?? 5;
    const scope = resolveAiClusterScope(principal);

    const results: Record<string, unknown[]> = {};
    const verifiedFacts: string[] = [];
    const missingInformation: string[] = [];
    const sources = [];

    if (hasAiPermission(principal, PERMISSIONS.ORDERS_READ)) {
      const [customers, products, salesOrders] = await Promise.all([
        prisma.customer.findMany({
          where: {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { code: { contains: q, mode: 'insensitive' } },
            ],
          },
          select: { id: true, code: true, name: true },
          take,
        }),
        prisma.product.findMany({
          where: {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { sku: { contains: q, mode: 'insensitive' } },
            ],
          },
          select: { id: true, sku: true, name: true },
          take,
        }),
        prisma.salesOrder.findMany({
          where: { orderNumber: { contains: q, mode: 'insensitive' } },
          select: { id: true, orderNumber: true, status: true },
          take,
        }),
      ]);
      results.customers = customers;
      results.products = products;
      results.salesOrders = salesOrders;
      verifiedFacts.push(
        ...customers.map((c) => `Customer ${c.code}: ${c.name}`),
        ...products.map((p) => `Product ${p.sku}: ${p.name}`),
        ...salesOrders.map((o) => `SalesOrder ${o.orderNumber}: ${o.status}`),
      );
      if (customers.length + products.length + salesOrders.length > 0) {
        sources.push({
          entityType: 'SalesOrder',
          label: `Search matches in Orders/Catalog for "${q}"`,
          module: 'orders',
          retrievedAt,
        });
      }
    }

    if (hasAiPermission(principal, PERMISSIONS.PROCUREMENT_READ)) {
      const [suppliers, purchaseOrders] = await Promise.all([
        prisma.supplier.findMany({
          where: {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { code: { contains: q, mode: 'insensitive' } },
            ],
          },
          select: { id: true, code: true, name: true },
          take,
        }),
        prisma.purchaseOrder.findMany({
          where: { poNumber: { contains: q, mode: 'insensitive' } },
          select: { id: true, poNumber: true, status: true },
          take,
        }),
      ]);
      results.suppliers = suppliers;
      results.purchaseOrders = purchaseOrders;
      verifiedFacts.push(
        ...suppliers.map((s) => `Supplier ${s.code}: ${s.name}`),
        ...purchaseOrders.map((p) => `PurchaseOrder ${p.poNumber}: ${p.status}`),
      );
      if (suppliers.length + purchaseOrders.length > 0) {
        sources.push({
          entityType: 'PurchaseOrder',
          label: `Search matches in Procurement for "${q}"`,
          module: 'procurement',
          retrievedAt,
        });
      }
    }

    if (hasAiPermission(principal, PERMISSIONS.INVENTORY_READ)) {
      const rawMaterials = await prisma.rawMaterial.findMany({
        where: {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { sku: { contains: q, mode: 'insensitive' } },
          ],
        },
        select: { id: true, sku: true, name: true },
        take,
      });
      results.rawMaterials = rawMaterials;
      verifiedFacts.push(...rawMaterials.map((r) => `RawMaterial ${r.sku}: ${r.name}`));
      if (rawMaterials.length > 0) {
        sources.push({
          entityType: 'RawMaterial',
          label: `Search matches in Inventory for "${q}"`,
          module: 'inventory',
          retrievedAt,
        });
      }
    }

    if (hasAiPermission(principal, PERMISSIONS.PRODUCTION_READ)) {
      if (scope.mode === 'DENIED') {
        missingInformation.push('Production batch search omitted (no assigned artisan cluster).');
      } else {
        const batches = await prisma.productionBatch.findMany({
          where: {
            batchNumber: { contains: q, mode: 'insensitive' },
            ...(scope.mode === 'CLUSTER' ? { clusterId: scope.clusterId } : {}),
          },
          select: { id: true, batchNumber: true, status: true },
          take,
        });
        results.productionBatches = batches;
        verifiedFacts.push(...batches.map((b) => `ProductionBatch ${b.batchNumber}: ${b.status}`));
        if (batches.length > 0) {
          sources.push({
            entityType: 'ProductionBatch',
            label: `Search matches in Production for "${q}"`,
            module: 'production',
            retrievedAt,
          });
        }
      }
    }

    if (hasAiPermission(principal, PERMISSIONS.ARTISANS_READ)) {
      if (scope.mode === 'DENIED') {
        missingInformation.push('Artisan search omitted (no assigned artisan cluster).');
      } else {
        const artisans = await prisma.artisan.findMany({
          where: {
            OR: [
              { fullName: { contains: q, mode: 'insensitive' } },
              { artisanCode: { contains: q, mode: 'insensitive' } },
            ],
            ...(scope.mode === 'CLUSTER' ? { clusterId: scope.clusterId } : {}),
          },
          select: { id: true, artisanCode: true, fullName: true },
          take,
        });
        results.artisans = artisans;
        verifiedFacts.push(...artisans.map((a) => `Artisan ${a.artisanCode}: ${a.fullName}`));
        if (artisans.length > 0) {
          sources.push({
            entityType: 'Artisan',
            label: `Search matches in Artisans for "${q}"`,
            module: 'artisans',
            retrievedAt,
          });
        }
      }
    }

    const totalMatches = Object.values(results).reduce((sum, arr) => sum + arr.length, 0);

    return {
      summary: `Search for "${q}" returned ${String(totalMatches)} matching record(s) across your authorized ERP domains.`,
      data: { query: q, totalMatches, results },
      verifiedFacts,
      calculatedMetrics: [`Total search matches: ${String(totalMatches)}`],
      sources,
      missingInformation,
      retrievedAt,
    };
  },
};

export const financeTools = [getPaymentSummaryTool, searchErpRecordsTool];
