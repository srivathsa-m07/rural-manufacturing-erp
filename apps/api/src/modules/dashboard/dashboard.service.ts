import { prisma } from '../../lib/prisma.js';
import {
  PERMISSIONS,
  resolveClusterScope,
  type ClusterScopedPrincipal,
} from '../auth/permissions.js';
import { getStockSummary } from '../inventory/inventory.service.js';

export async function getOperationalSummary(principal: ClusterScopedPrincipal) {
  const perms = principal.permissions;
  const clusterScope = perms.includes(PERMISSIONS.CLUSTER_READ_ALL)
    ? undefined
    : (principal.clusterId ?? undefined);

  const summary: Record<string, unknown> = {};

  if (perms.includes(PERMISSIONS.ORDERS_READ)) {
    summary.salesOrders = await prisma.salesOrder.groupBy({
      by: ['status'],
      _count: { _all: true },
    });
  }

  if (perms.includes(PERMISSIONS.PROCUREMENT_READ)) {
    summary.purchaseOrders = await prisma.purchaseOrder.groupBy({
      by: ['status'],
      _count: { _all: true },
    });
  }

  if (perms.includes(PERMISSIONS.PRODUCTION_READ)) {
    summary.productionBatches = await prisma.productionBatch.groupBy({
      by: ['status'],
      ...(clusterScope ? { where: { clusterId: clusterScope } } : {}),
      _count: { _all: true },
    });
  }

  if (perms.includes(PERMISSIONS.QUALITY_READ)) {
    summary.qualityInspections = await prisma.qualityInspection.groupBy({
      by: ['outcome'],
      _count: { _all: true },
    });
  }

  if (perms.includes(PERMISSIONS.PAYMENTS_READ)) {
    summary.payments = await prisma.paymentRecord.groupBy({
      by: ['status'],
      _count: { _all: true },
      _sum: { totalAmount: true },
    });
  }

  return summary;
}

export async function getExecutiveAnalytics(principal: ClusterScopedPrincipal) {
  const perms = principal.permissions;
  const scope = resolveClusterScope(principal);
  const clusterFilter = scope.mode === 'CLUSTER' ? scope.clusterId : undefined;
  const deniedScope = scope.mode === 'DENIED';
  const now = new Date();
  const in7Days = new Date(now.getTime() + 7 * 86_400_000);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86_400_000);

  const analytics: Record<string, unknown> = {
    generatedAt: now.toISOString(),
  };

  if (perms.includes(PERMISSIONS.ORDERS_READ)) {
    const orders = await prisma.salesOrder.findMany({
      include: { customer: { select: { name: true } } },
      orderBy: { dueDate: 'asc' },
    });
    const openOrders = orders.filter((o) => o.status !== 'FULFILLED' && o.status !== 'CANCELLED');
    const overdueOrders = openOrders.filter((o) => o.dueDate && o.dueDate < now);
    const dueSoonOrders = openOrders.filter(
      (o) => o.dueDate && o.dueDate >= now && o.dueDate <= in7Days,
    );
    const activeOrders = orders.filter((o) => o.status !== 'CANCELLED');
    const fulfilledCount = orders.filter((o) => o.status === 'FULFILLED').length;
    const statusMap = new Map<string, { status: string; count: number; amount: number }>();
    for (const o of orders) {
      const entry = statusMap.get(o.status) ?? { status: o.status, count: 0, amount: 0 };
      entry.count += 1;
      entry.amount += Number(o.totalAmount);
      statusMap.set(o.status, entry);
    }

    analytics.orders = {
      totalCount: orders.length,
      openCount: openOrders.length,
      overdueCount: overdueOrders.length,
      dueSoonCount: dueSoonOrders.length,
      fulfilledCount,
      fulfillmentRatePct:
        activeOrders.length > 0 ? Math.round((fulfilledCount / activeOrders.length) * 100) : 0,
      overdueOrders: overdueOrders.slice(0, 5).map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        customerName: o.customer.name,
        dueDate: o.dueDate?.toISOString() ?? null,
        totalAmount: o.totalAmount.toString(),
        status: o.status,
      })),
      revenueByStatus: Array.from(statusMap.values()),
    };
  }

  if (perms.includes(PERMISSIONS.PROCUREMENT_READ)) {
    const pos = await prisma.purchaseOrder.findMany({
      include: { supplier: { select: { name: true } } },
      orderBy: { expectedDate: 'asc' },
    });
    const openPos = pos.filter((p) => p.status !== 'RECEIVED' && p.status !== 'CANCELLED');
    const overduePos = openPos.filter((p) => p.expectedDate && p.expectedDate < now);
    analytics.procurement = {
      totalCount: pos.length,
      openCount: openPos.length,
      overdueCount: overduePos.length,
      overduePos: overduePos.slice(0, 5).map((p) => ({
        id: p.id,
        poNumber: p.poNumber,
        supplierName: p.supplier.name,
        expectedDate: p.expectedDate?.toISOString() ?? null,
        totalAmount: p.totalAmount.toString(),
        status: p.status,
      })),
    };
  }

  if (perms.includes(PERMISSIONS.INVENTORY_READ)) {
    const [stock, materials] = await Promise.all([
      getStockSummary({}),
      prisma.rawMaterial.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } }),
    ]);
    const onHandMap = new Map<string, number>();
    for (const row of stock) {
      if (row.rawMaterialId) {
        onHandMap.set(
          row.rawMaterialId,
          (onHandMap.get(row.rawMaterialId) ?? 0) + Number(row.onHandQuantity),
        );
      }
    }
    const alerts = materials
      .map((m) => {
        const onHand = onHandMap.get(m.id) ?? 0;
        const threshold = Number(m.reorderThreshold ?? 0);
        return {
          rawMaterialId: m.id,
          sku: m.sku,
          name: m.name,
          unitOfMeasure: m.unitOfMeasure,
          onHand,
          reorderThreshold: threshold,
          shortfall: Math.max(0, Number((threshold - onHand).toFixed(3))),
        };
      })
      .filter((a) => a.reorderThreshold > 0 && a.onHand <= a.reorderThreshold)
      .sort((a, b) => b.shortfall - a.shortfall);

    analytics.inventory = {
      totalRawMaterials: materials.length,
      belowThresholdCount: alerts.length,
      topAlerts: alerts.slice(0, 5),
    };
  }

  if (perms.includes(PERMISSIONS.PRODUCTION_READ) && !deniedScope) {
    const [plans, batches] = await Promise.all([
      prisma.productionPlan.count({
        where: {
          status: { in: ['SCHEDULED', 'IN_PROGRESS'] },
          ...(clusterFilter ? { clusterId: clusterFilter } : {}),
        },
      }),
      prisma.productionBatch.findMany({
        where: clusterFilter ? { clusterId: clusterFilter } : {},
        include: { cluster: { select: { code: true, name: true } } },
      }),
    ]);

    let totalTargetUnits = 0;
    let totalProducedUnits = 0;
    let completedBatches = 0;
    const clusterMap = new Map<
      string,
      {
        clusterCode: string;
        clusterName: string;
        batchCount: number;
        targetUnits: number;
        producedUnits: number;
      }
    >();

    for (const b of batches) {
      const target = Number(b.targetQuantity);
      const produced = Number(b.producedQuantity);
      totalTargetUnits += target;
      totalProducedUnits += produced;
      if (b.status === 'COMPLETED') completedBatches += 1;

      const key = b.cluster?.code ?? 'UNASSIGNED';
      const entry = clusterMap.get(key) ?? {
        clusterCode: key,
        clusterName: b.cluster?.name ?? 'Central / Unassigned',
        batchCount: 0,
        targetUnits: 0,
        producedUnits: 0,
      };
      entry.batchCount += 1;
      entry.targetUnits += target;
      entry.producedUnits += produced;
      clusterMap.set(key, entry);
    }

    analytics.production = {
      activePlans: plans,
      totalBatches: batches.length,
      completedBatches,
      totalTargetUnits,
      totalProducedUnits,
      clusterBreakdown: Array.from(clusterMap.values()),
    };
  }

  if (perms.includes(PERMISSIONS.QUALITY_READ) && !deniedScope) {
    const inspections = await prisma.qualityInspection.findMany({
      where: clusterFilter ? { productionBatch: { clusterId: clusterFilter } } : {},
    });
    let totalInspected = 0;
    let totalRejected = 0;
    let pendingCount = 0;
    let reworkCount = 0;
    let failedCount = 0;
    for (const q of inspections) {
      totalInspected += Number(q.inspectedQuantity);
      totalRejected += Number(q.rejectedQuantity);
      if (q.outcome === 'PENDING') pendingCount += 1;
      if (q.outcome === 'REWORK') reworkCount += 1;
      if (q.outcome === 'FAILED') failedCount += 1;
    }
    const passYieldPct =
      totalInspected > 0
        ? Math.round(((totalInspected - totalRejected) / totalInspected) * 1000) / 10
        : 100;

    analytics.quality = {
      totalInspections: inspections.length,
      pendingCount,
      reworkCount,
      failedCount,
      totalInspected,
      totalRejected,
      passYieldPct,
    };
  }

  if (
    (perms.includes(PERMISSIONS.ARTISANS_READ) || perms.includes(PERMISSIONS.PAYMENTS_READ)) &&
    !deniedScope
  ) {
    const [activeArtisans, recentPresentCount, pendingEarnings, approvedEarnings, paidPayments] =
      await Promise.all([
        prisma.artisan.count({
          where: { isActive: true, ...(clusterFilter ? { clusterId: clusterFilter } : {}) },
        }),
        prisma.attendanceRecord.count({
          where: {
            attendanceDate: { gte: thirtyDaysAgo },
            status: 'PRESENT',
            ...(clusterFilter ? { clusterId: clusterFilter } : {}),
          },
        }),
        prisma.artisanEarning.aggregate({
          where: {
            status: 'PENDING',
            ...(clusterFilter ? { artisan: { clusterId: clusterFilter } } : {}),
          },
          _count: { _all: true },
          _sum: { grossAmount: true },
        }),
        prisma.artisanEarning.aggregate({
          where: {
            status: 'APPROVED',
            ...(clusterFilter ? { artisan: { clusterId: clusterFilter } } : {}),
          },
          _count: { _all: true },
          _sum: { grossAmount: true },
        }),
        prisma.paymentRecord.aggregate({
          where: {
            status: 'PROCESSED',
            ...(clusterFilter ? { artisan: { clusterId: clusterFilter } } : {}),
          },
          _sum: { totalAmount: true },
        }),
      ]);

    const pendingTotal = Number(pendingEarnings._sum.grossAmount ?? 0);
    const approvedTotal = Number(approvedEarnings._sum.grossAmount ?? 0);

    analytics.workforce = {
      activeArtisans,
      recentPresentCount,
      pendingEarningsCount: pendingEarnings._count._all,
      approvedEarningsCount: approvedEarnings._count._all,
      unpaidEarningsTotal: (pendingTotal + approvedTotal).toFixed(2),
      paidTotal: Number(paidPayments._sum.totalAmount ?? 0).toFixed(2),
    };
  }

  return analytics;
}
