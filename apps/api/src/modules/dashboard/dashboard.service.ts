import { prisma } from '../../lib/prisma.js';
import { PERMISSIONS, type ClusterScopedPrincipal } from '../auth/permissions.js';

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
