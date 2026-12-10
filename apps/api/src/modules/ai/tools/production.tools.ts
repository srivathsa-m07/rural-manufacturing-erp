import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../../lib/prisma.js';
import { PERMISSIONS } from '../../auth/permissions.js';
import * as productionService from '../../production/production.service.js';
import { hasAiPermission, resolveAiClusterScope } from '../safety/permission-guard.js';
import { sanitizeUntrustedText, type ErpToolDefinition } from './tool-registry.js';

const BATCH_STATUSES = ['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'HOLD', 'CANCELLED'] as const;

const productionSummarySchema = z.object({
  status: z.enum(BATCH_STATUSES).optional(),
  limit: z.number().int().min(1).max(20).optional(),
});

const batchDetailsSchema = z.object({
  batchId: z.string().trim().min(1).max(100).optional(),
  batchNumber: z.string().trim().min(1).max(100).optional(),
});

export const getProductionSummaryTool: ErpToolDefinition<typeof productionSummarySchema> = {
  name: 'get_production_summary',
  description:
    'Retrieve production plans and production batch counts by status, target vs produced quantities, and recent batches within your authorized cluster scope.',
  module: 'production',
  requiredPermissions: [PERMISSIONS.PRODUCTION_READ],
  clusterScoped: true,
  inputSchema: productionSummarySchema,
  async execute(input, principal) {
    const retrievedAt = new Date().toISOString();
    const limit = input.limit ?? 10;
    const scope = resolveAiClusterScope(principal);
    if (scope.mode === 'DENIED') {
      return {
        summary: 'Cluster assignment or cluster:read_all is required for production data.',
        data: { batches: [] },
        verifiedFacts: [],
        calculatedMetrics: [],
        sources: [],
        missingInformation: [
          'Production data requires an assigned artisan cluster or cluster:read_all permission.',
        ],
        retrievedAt,
      };
    }

    const clusterWhere = scope.mode === 'CLUSTER' ? { clusterId: scope.clusterId } : {};

    const [plansResult, batchGroups, batches] = await Promise.all([
      productionService.listProductionPlans(
        { page: 1, pageSize: limit, skip: 0, take: limit },
        principal,
        {},
      ),
      prisma.productionBatch.groupBy({
        by: ['status'],
        where: clusterWhere,
        _count: { _all: true },
        _sum: { targetQuantity: true, producedQuantity: true },
      }),
      prisma.productionBatch.findMany({
        where: {
          ...clusterWhere,
          ...(input.status ? { status: input.status } : {}),
        },
        include: { product: true, productionPlan: true, cluster: true },
        orderBy: { createdAt: 'desc' },
        take: limit,
      }),
    ]);

    const totalBatches = batchGroups.reduce((s, g) => s + g._count._all, 0);
    const serializedBatches = batches.map((b) => ({
      id: b.id,
      batchNumber: b.batchNumber,
      status: b.status,
      productSku: b.product.sku,
      productName: b.product.name,
      planNumber: b.productionPlan.planNumber,
      clusterCode: b.cluster?.code ?? null,
      targetQuantity: b.targetQuantity.toString(),
      producedQuantity: b.producedQuantity.toString(),
      startedAt: b.startedAt ? b.startedAt.toISOString() : null,
      completedAt: b.completedAt ? b.completedAt.toISOString() : null,
    }));

    return {
      summary: `Found ${String(plansResult.total)} production plan(s) and ${String(totalBatches)} production batch(es) in your authorized scope.`,
      data: {
        totalPlans: plansResult.total,
        totalBatches,
        byBatchStatus: batchGroups.map((g) => ({
          status: g.status,
          count: g._count._all,
          targetQuantity: (g._sum.targetQuantity ?? new Prisma.Decimal(0)).toString(),
          producedQuantity: (g._sum.producedQuantity ?? new Prisma.Decimal(0)).toString(),
        })),
        batches: serializedBatches,
      },
      verifiedFacts: serializedBatches.map(
        (b) =>
          `Batch ${b.batchNumber} (${b.productName}): ${b.status}, produced ${b.producedQuantity}/${b.targetQuantity}${b.clusterCode ? ` [cluster ${b.clusterCode}]` : ''}`,
      ),
      calculatedMetrics: [
        `Production plans: ${String(plansResult.total)}`,
        ...batchGroups.map(
          (g) =>
            `${g.status}: ${String(g._count._all)} batch(es), produced ${(g._sum.producedQuantity ?? new Prisma.Decimal(0)).toString()}/${(g._sum.targetQuantity ?? new Prisma.Decimal(0)).toString()}`,
        ),
      ],
      sources: [
        {
          entityType: 'ProductionBatch',
          label:
            scope.mode === 'CLUSTER'
              ? `Production plans & batches (cluster ${scope.clusterId})`
              : 'Production plans & batches (all clusters)',
          module: 'production',
          retrievedAt,
        },
      ],
      missingInformation: [],
      retrievedAt,
    };
  },
};

export const getBatchDetailsTool: ErpToolDefinition<typeof batchDetailsSchema> = {
  name: 'get_batch_details',
  description:
    'Retrieve detailed information for a production batch (by batchId or batchNumber), including work assignments, work logs, and authorized quality status.',
  module: 'production',
  requiredPermissions: [PERMISSIONS.PRODUCTION_READ],
  clusterScoped: true,
  inputSchema: batchDetailsSchema,
  async execute(input, principal) {
    const retrievedAt = new Date().toISOString();
    const scope = resolveAiClusterScope(principal);
    if (scope.mode === 'DENIED') {
      return {
        summary: 'Cluster assignment or cluster:read_all is required for batch details.',
        data: { found: false },
        verifiedFacts: [],
        calculatedMetrics: [],
        sources: [],
        missingInformation: [
          'Production batch details require an assigned artisan cluster or cluster:read_all permission.',
        ],
        retrievedAt,
      };
    }

    if (!input.batchId && !input.batchNumber) {
      return {
        summary: 'Please provide a batchNumber or batchId to inspect batch details.',
        data: { found: false },
        verifiedFacts: [],
        calculatedMetrics: [],
        sources: [],
        missingInformation: ['A batchNumber or batchId is required.'],
        retrievedAt,
      };
    }

    const canReadQuality = hasAiPermission(principal, PERMISSIONS.QUALITY_READ);
    const canReadArtisans = hasAiPermission(principal, PERMISSIONS.ARTISANS_READ);

    const batch = await prisma.productionBatch.findFirst({
      where: {
        ...(input.batchId
          ? { id: input.batchId }
          : { batchNumber: { equals: input.batchNumber ?? '', mode: 'insensitive' } }),
        ...(scope.mode === 'CLUSTER' ? { clusterId: scope.clusterId } : {}),
      },
      include: {
        product: true,
        productionPlan: true,
        cluster: true,
        workAssignments: { include: { artisan: true } },
        workLogs: { include: { artisan: true }, orderBy: { workDate: 'desc' }, take: 15 },
        ...(canReadQuality ? { qualityInspections: true } : {}),
      },
    });

    if (!batch) {
      return {
        summary: `No authorized production batch found matching "${input.batchNumber ?? input.batchId ?? ''}".`,
        data: { found: false },
        verifiedFacts: [],
        calculatedMetrics: [],
        sources: [],
        missingInformation: [
          `Production batch "${input.batchNumber ?? input.batchId ?? ''}" was not found in your authorized cluster scope.`,
        ],
        retrievedAt,
      };
    }

    const assignments = batch.workAssignments.map((a) => ({
      id: a.id,
      artisanCode: canReadArtisans ? a.artisan.artisanCode : '[restricted]',
      artisanName: canReadArtisans ? a.artisan.fullName : '[requires artisans:read]',
      assignedQuantity: a.assignedQuantity.toString(),
      status: a.status,
    }));

    const workLogs = batch.workLogs.map((w) => ({
      workDate: w.workDate.toISOString(),
      artisanName: canReadArtisans ? w.artisan.fullName : '[requires artisans:read]',
      quantityCompleted: w.quantityCompleted.toString(),
      hoursWorked: w.hoursWorked ? w.hoursWorked.toString() : null,
      notes: sanitizeUntrustedText(w.notes),
    }));

    const qualitySummary =
      'qualityInspections' in batch && Array.isArray(batch.qualityInspections)
        ? batch.qualityInspections.map((q) => ({
            inspectionNumber: q.inspectionNumber,
            outcome: q.outcome,
            inspectedQuantity: q.inspectedQuantity.toString(),
            rejectedQuantity: q.rejectedQuantity.toString(),
          }))
        : null;

    const missingInformation: string[] = [];
    if (!canReadQuality) {
      missingInformation.push(
        'Quality inspection details omitted (requires quality:read permission).',
      );
    }
    if (!canReadArtisans) {
      missingInformation.push('Artisan names omitted (requires artisans:read permission).');
    }

    return {
      summary: `Batch ${batch.batchNumber} (${batch.product.name}) is ${batch.status}: produced ${batch.producedQuantity.toString()}/${batch.targetQuantity.toString()} ${batch.product.unitOfMeasure} across ${String(assignments.length)} assignment(s) and ${String(workLogs.length)} work log(s).`,
      data: {
        found: true,
        batch: {
          id: batch.id,
          batchNumber: batch.batchNumber,
          status: batch.status,
          productSku: batch.product.sku,
          productName: batch.product.name,
          planNumber: batch.productionPlan.planNumber,
          clusterName: batch.cluster?.name ?? null,
          targetQuantity: batch.targetQuantity.toString(),
          producedQuantity: batch.producedQuantity.toString(),
          assignments,
          workLogs,
          ...(qualitySummary ? { qualityInspections: qualitySummary } : {}),
        },
      },
      verifiedFacts: [
        `Batch ${batch.batchNumber}: ${batch.status}, produced=${batch.producedQuantity.toString()}/${batch.targetQuantity.toString()}`,
        ...assignments.map(
          (a) => `Assignment ${a.artisanName}: ${a.assignedQuantity} (${a.status})`,
        ),
      ],
      calculatedMetrics: [
        `Work assignments: ${String(assignments.length)}`,
        `Work logs: ${String(workLogs.length)}`,
        ...(qualitySummary ? [`Quality inspections: ${String(qualitySummary.length)}`] : []),
      ],
      sources: [
        {
          entityType: 'ProductionBatch',
          entityId: batch.id,
          label: `Production Batch ${batch.batchNumber}`,
          module: 'production',
          retrievedAt,
        },
      ],
      missingInformation,
      retrievedAt,
    };
  },
};

export const productionTools = [getProductionSummaryTool, getBatchDetailsTool];
