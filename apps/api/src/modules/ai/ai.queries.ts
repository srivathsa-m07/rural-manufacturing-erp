import type { AiSourceReference } from '@kottravai/shared';
import { prisma } from '../../lib/prisma.js';
import { PERMISSIONS, resolveClusterScope } from '../auth/permissions.js';
import type { AiDataLoader, AiPrincipal, ErpContextResult } from './ai.types.js';

export type { AiDataLoader, ErpContextResult } from './ai.types.js';

export const prismaAiDataLoader: AiDataLoader = async (
  intent: string,
  principal: AiPrincipal,
): Promise<ErpContextResult> => {
  const perms = principal.permissions;
  const clusterScope = resolveClusterScope(principal);
  const retrievedAt = new Date().toISOString();

  const verifiedData: string[] = [];
  const calculatedMetrics: string[] = [];
  const missingInformation: string[] = [];
  const sources: AiSourceReference[] = [];

  if (intent === 'orders' || intent === 'summary') {
    if (perms.includes(PERMISSIONS.ORDERS_READ)) {
      const pending = await prisma.salesOrder.findMany({
        where: { status: { in: ['DRAFT', 'CONFIRMED', 'IN_PRODUCTION'] } },
        select: { id: true, orderNumber: true, status: true, totalAmount: true },
        orderBy: { orderDate: 'desc' },
        take: 10,
      });
      calculatedMetrics.push(`Pending sales orders: ${String(pending.length)}`);
      for (const o of pending) {
        verifiedData.push(`Order ${o.orderNumber}: ${o.status} (INR ${o.totalAmount.toString()})`);
      }
      sources.push({
        entityType: 'SalesOrder',
        label: 'Open sales orders (DRAFT, CONFIRMED, IN_PRODUCTION)',
        module: 'orders',
        retrievedAt,
      });
    } else {
      missingInformation.push('Orders data requires orders:read permission.');
    }
  }

  if (intent === 'production' || intent === 'summary') {
    if (!perms.includes(PERMISSIONS.PRODUCTION_READ)) {
      missingInformation.push('Production data requires production:read permission.');
    } else if (clusterScope.mode === 'DENIED') {
      missingInformation.push(
        'Production data requires an assigned artisan cluster or cluster:read_all permission.',
      );
    } else {
      const batches = await prisma.productionBatch.findMany({
        where: {
          status: { in: ['PLANNED', 'IN_PROGRESS', 'HOLD'] },
          ...(clusterScope.mode === 'CLUSTER' ? { clusterId: clusterScope.clusterId } : {}),
        },
        select: {
          id: true,
          batchNumber: true,
          status: true,
          targetQuantity: true,
          producedQuantity: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      });
      calculatedMetrics.push(`Active/planned batches: ${String(batches.length)}`);
      for (const b of batches) {
        verifiedData.push(
          `Batch ${b.batchNumber}: ${b.status} (${b.producedQuantity.toString()}/${b.targetQuantity.toString()})`,
        );
      }
      sources.push({
        entityType: 'ProductionBatch',
        label:
          clusterScope.mode === 'CLUSTER'
            ? `Cluster production batches (${clusterScope.clusterId})`
            : 'Production batches (all clusters)',
        module: 'production',
        retrievedAt,
      });
    }
  }

  if (intent === 'quality' || intent === 'summary') {
    if (!perms.includes(PERMISSIONS.QUALITY_READ)) {
      missingInformation.push('Quality data requires quality:read permission.');
    } else if (clusterScope.mode === 'DENIED') {
      missingInformation.push(
        'Quality data requires an assigned artisan cluster or cluster:read_all permission.',
      );
    } else {
      const pendingInspections = await prisma.qualityInspection.count({
        where: {
          outcome: { in: ['PENDING', 'REWORK'] },
          ...(clusterScope.mode === 'CLUSTER'
            ? { productionBatch: { clusterId: clusterScope.clusterId } }
            : {}),
        },
      });
      calculatedMetrics.push(`Pending/rework quality inspections: ${String(pendingInspections)}`);
      sources.push({
        entityType: 'QualityInspection',
        label:
          clusterScope.mode === 'CLUSTER'
            ? `Cluster quality inspections (${clusterScope.clusterId})`
            : 'Quality inspections (all clusters)',
        module: 'quality',
        retrievedAt,
      });
    }
  }

  if (intent === 'payments' || intent === 'summary') {
    if (!perms.includes(PERMISSIONS.PAYMENTS_READ)) {
      missingInformation.push('Earnings data requires payments:read permission.');
    } else if (clusterScope.mode === 'DENIED') {
      missingInformation.push(
        'Earnings data requires an assigned artisan cluster or cluster:read_all permission.',
      );
    } else {
      const unpaid = await prisma.artisanEarning.aggregate({
        where: {
          status: { in: ['PENDING', 'APPROVED'] },
          ...(clusterScope.mode === 'CLUSTER'
            ? { artisan: { clusterId: clusterScope.clusterId } }
            : {}),
        },
        _count: { _all: true },
        _sum: { grossAmount: true },
      });
      calculatedMetrics.push(
        `Unpaid earnings count: ${String(unpaid._count._all)}, total: INR ${(unpaid._sum.grossAmount ?? 0).toString()}`,
      );
      sources.push({
        entityType: 'ArtisanEarning',
        label:
          clusterScope.mode === 'CLUSTER'
            ? `Cluster unpaid artisan earnings (${clusterScope.clusterId})`
            : 'Unpaid artisan earnings (all clusters)',
        module: 'artisans',
        retrievedAt,
      });
    }
  }

  return { verifiedData, calculatedMetrics, missingInformation, sources, retrievedAt };
};
