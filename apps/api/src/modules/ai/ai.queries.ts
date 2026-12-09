import { prisma } from '../../lib/prisma.js';
import { PERMISSIONS, type ClusterScopedPrincipal } from '../auth/permissions.js';

export interface ErpContextResult {
  verifiedData: string[];
  calculatedMetrics: string[];
  missingInformation: string[];
}

export type AiDataLoader = (
  intent: string,
  principal: ClusterScopedPrincipal,
) => Promise<ErpContextResult>;

export const prismaAiDataLoader: AiDataLoader = async (intent, principal) => {
  const perms = principal.permissions;
  const clusterScope = perms.includes(PERMISSIONS.CLUSTER_READ_ALL)
    ? undefined
    : (principal.clusterId ?? undefined);

  const verifiedData: string[] = [];
  const calculatedMetrics: string[] = [];
  const missingInformation: string[] = [];

  if (intent === 'orders' || intent === 'summary') {
    if (perms.includes(PERMISSIONS.ORDERS_READ)) {
      const pending = await prisma.salesOrder.findMany({
        where: { status: { in: ['DRAFT', 'CONFIRMED', 'IN_PRODUCTION'] } },
        select: { orderNumber: true, status: true, totalAmount: true },
        take: 10,
      });
      calculatedMetrics.push(`Pending sales orders: ${String(pending.length)}`);
      for (const o of pending) {
        verifiedData.push(`Order ${o.orderNumber}: ${o.status} (INR ${o.totalAmount.toString()})`);
      }
    } else {
      missingInformation.push('Orders data requires orders:read permission.');
    }
  }

  if (intent === 'production' || intent === 'summary') {
    if (perms.includes(PERMISSIONS.PRODUCTION_READ)) {
      const batches = await prisma.productionBatch.findMany({
        where: {
          status: { in: ['PLANNED', 'IN_PROGRESS', 'HOLD'] },
          ...(clusterScope ? { clusterId: clusterScope } : {}),
        },
        select: { batchNumber: true, status: true, targetQuantity: true, producedQuantity: true },
        take: 10,
      });
      calculatedMetrics.push(`Active/planned batches: ${String(batches.length)}`);
      for (const b of batches) {
        verifiedData.push(
          `Batch ${b.batchNumber}: ${b.status} (${b.producedQuantity.toString()}/${b.targetQuantity.toString()})`,
        );
      }
    } else {
      missingInformation.push('Production data requires production:read permission.');
    }
  }

  if (intent === 'quality' || intent === 'summary') {
    if (perms.includes(PERMISSIONS.QUALITY_READ)) {
      const pendingInspections = await prisma.qualityInspection.count({
        where: { outcome: { in: ['PENDING', 'REWORK'] } },
      });
      calculatedMetrics.push(`Pending/rework quality inspections: ${String(pendingInspections)}`);
    } else {
      missingInformation.push('Quality data requires quality:read permission.');
    }
  }

  if (intent === 'payments' || intent === 'summary') {
    if (perms.includes(PERMISSIONS.PAYMENTS_READ)) {
      const unpaid = await prisma.artisanEarning.aggregate({
        where: { status: { in: ['PENDING', 'APPROVED'] } },
        _count: { _all: true },
        _sum: { grossAmount: true },
      });
      calculatedMetrics.push(
        `Unpaid earnings count: ${String(unpaid._count._all)}, total: INR ${(unpaid._sum.grossAmount ?? 0).toString()}`,
      );
    } else {
      missingInformation.push('Earnings data requires payments:read permission.');
    }
  }

  return { verifiedData, calculatedMetrics, missingInformation };
};
