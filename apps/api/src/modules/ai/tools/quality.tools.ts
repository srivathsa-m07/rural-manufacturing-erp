import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../../lib/prisma.js';
import { PERMISSIONS } from '../../auth/permissions.js';
import { resolveAiClusterScope } from '../safety/permission-guard.js';
import { sanitizeUntrustedText, type ErpToolDefinition } from './tool-registry.js';

const QUALITY_OUTCOMES = ['PENDING', 'PASSED', 'FAILED', 'REWORK'] as const;

const qualitySummarySchema = z.object({
  outcome: z.enum(QUALITY_OUTCOMES).optional(),
  limit: z.number().int().min(1).max(20).optional(),
});

const qualityDetailsSchema = z.object({
  inspectionId: z.string().trim().min(1).max(100).optional(),
  inspectionNumber: z.string().trim().min(1).max(100).optional(),
  batchNumber: z.string().trim().min(1).max(100).optional(),
});

export const getQualitySummaryTool: ErpToolDefinition<typeof qualitySummarySchema> = {
  name: 'get_quality_summary',
  description:
    'Retrieve quality inspection counts by outcome (PENDING, PASSED, FAILED, REWORK), rejection rates, and recent inspections within your cluster scope.',
  module: 'quality',
  requiredPermissions: [PERMISSIONS.QUALITY_READ],
  clusterScoped: true,
  inputSchema: qualitySummarySchema,
  async execute(input, principal) {
    const retrievedAt = new Date().toISOString();
    const limit = input.limit ?? 10;
    const scope = resolveAiClusterScope(principal);
    if (scope.mode === 'DENIED') {
      return {
        summary: 'Cluster assignment or cluster:read_all is required for quality data.',
        data: { inspections: [] },
        verifiedFacts: [],
        calculatedMetrics: [],
        sources: [],
        missingInformation: [
          'Quality inspection data requires an assigned artisan cluster or cluster:read_all permission.',
        ],
        retrievedAt,
      };
    }

    const clusterFilter: Prisma.QualityInspectionWhereInput =
      scope.mode === 'CLUSTER' ? { productionBatch: { clusterId: scope.clusterId } } : {};

    const [outcomeGroups, inspections] = await Promise.all([
      prisma.qualityInspection.groupBy({
        by: ['outcome'],
        where: clusterFilter,
        _count: { _all: true },
        _sum: { inspectedQuantity: true, rejectedQuantity: true },
      }),
      prisma.qualityInspection.findMany({
        where: {
          ...clusterFilter,
          ...(input.outcome ? { outcome: input.outcome } : {}),
        },
        include: { productionBatch: { include: { product: true } } },
        orderBy: { inspectedAt: 'desc' },
        take: limit,
      }),
    ]);

    const totalInspections = outcomeGroups.reduce((s, g) => s + g._count._all, 0);
    const totalInspected = outcomeGroups.reduce(
      (s, g) => s.add(g._sum.inspectedQuantity ?? new Prisma.Decimal(0)),
      new Prisma.Decimal(0),
    );
    const totalRejected = outcomeGroups.reduce(
      (s, g) => s.add(g._sum.rejectedQuantity ?? new Prisma.Decimal(0)),
      new Prisma.Decimal(0),
    );

    const serialized = inspections.map((q) => ({
      id: q.id,
      inspectionNumber: q.inspectionNumber,
      outcome: q.outcome,
      batchNumber: q.productionBatch.batchNumber,
      productName: q.productionBatch.product.name,
      inspectedQuantity: q.inspectedQuantity.toString(),
      rejectedQuantity: q.rejectedQuantity.toString(),
      inspectedAt: q.inspectedAt.toISOString(),
      notes: sanitizeUntrustedText(q.notes),
    }));

    return {
      summary: `Found ${String(totalInspections)} quality inspection(s) in your scope (inspected=${totalInspected.toString()}, rejected=${totalRejected.toString()}).`,
      data: {
        totalInspections,
        totalInspected: totalInspected.toString(),
        totalRejected: totalRejected.toString(),
        byOutcome: outcomeGroups.map((g) => ({
          outcome: g.outcome,
          count: g._count._all,
          inspectedQuantity: (g._sum.inspectedQuantity ?? new Prisma.Decimal(0)).toString(),
          rejectedQuantity: (g._sum.rejectedQuantity ?? new Prisma.Decimal(0)).toString(),
        })),
        inspections: serialized,
      },
      verifiedFacts: serialized.map(
        (q) =>
          `Inspection ${q.inspectionNumber} (Batch ${q.batchNumber}): ${q.outcome}, inspected=${q.inspectedQuantity}, rejected=${q.rejectedQuantity}`,
      ),
      calculatedMetrics: [
        ...outcomeGroups.map((g) => `${g.outcome}: ${String(g._count._all)} inspection(s)`),
        `Total inspected qty: ${totalInspected.toString()}`,
        `Total rejected qty: ${totalRejected.toString()}`,
      ],
      sources: [
        {
          entityType: 'QualityInspection',
          label:
            scope.mode === 'CLUSTER'
              ? `Quality inspections (cluster ${scope.clusterId})`
              : 'Quality inspections (all clusters)',
          module: 'quality',
          retrievedAt,
        },
      ],
      missingInformation: [],
      retrievedAt,
    };
  },
};

export const getQualityInspectionDetailsTool: ErpToolDefinition<typeof qualityDetailsSchema> = {
  name: 'get_quality_inspection_details',
  description:
    'Retrieve details and corrective action notes for a specific quality inspection by inspectionNumber, inspectionId, or batchNumber.',
  module: 'quality',
  requiredPermissions: [PERMISSIONS.QUALITY_READ],
  clusterScoped: true,
  inputSchema: qualityDetailsSchema,
  async execute(input, principal) {
    const retrievedAt = new Date().toISOString();
    const scope = resolveAiClusterScope(principal);
    if (scope.mode === 'DENIED') {
      return {
        summary: 'Cluster assignment or cluster:read_all is required for inspection details.',
        data: { found: false },
        verifiedFacts: [],
        calculatedMetrics: [],
        sources: [],
        missingInformation: [
          'Quality inspection details require an assigned artisan cluster or cluster:read_all permission.',
        ],
        retrievedAt,
      };
    }

    if (!input.inspectionId && !input.inspectionNumber && !input.batchNumber) {
      return {
        summary: 'Please provide an inspectionNumber, inspectionId, or batchNumber.',
        data: { found: false },
        verifiedFacts: [],
        calculatedMetrics: [],
        sources: [],
        missingInformation: ['An inspection identifier or batchNumber is required.'],
        retrievedAt,
      };
    }

    const inspection = await prisma.qualityInspection.findFirst({
      where: {
        ...(input.inspectionId ? { id: input.inspectionId } : {}),
        ...(input.inspectionNumber
          ? { inspectionNumber: { equals: input.inspectionNumber, mode: 'insensitive' } }
          : {}),
        productionBatch: {
          ...(scope.mode === 'CLUSTER' ? { clusterId: scope.clusterId } : {}),
          ...(input.batchNumber
            ? { batchNumber: { equals: input.batchNumber, mode: 'insensitive' } }
            : {}),
        },
      },
      include: { productionBatch: { include: { product: true } } },
      orderBy: { inspectedAt: 'desc' },
    });

    if (!inspection) {
      return {
        summary: 'No matching quality inspection was found in your authorized cluster scope.',
        data: { found: false },
        verifiedFacts: [],
        calculatedMetrics: [],
        sources: [],
        missingInformation: ['No matching quality inspection found in your cluster scope.'],
        retrievedAt,
      };
    }

    const notes = sanitizeUntrustedText(inspection.notes, 400);

    return {
      summary: `Inspection ${inspection.inspectionNumber} for batch ${inspection.productionBatch.batchNumber} (${inspection.productionBatch.product.name}) has outcome ${inspection.outcome} (${inspection.rejectedQuantity.toString()} rejected out of ${inspection.inspectedQuantity.toString()}).`,
      data: {
        found: true,
        inspection: {
          id: inspection.id,
          inspectionNumber: inspection.inspectionNumber,
          outcome: inspection.outcome,
          batchNumber: inspection.productionBatch.batchNumber,
          productName: inspection.productionBatch.product.name,
          inspectedQuantity: inspection.inspectedQuantity.toString(),
          rejectedQuantity: inspection.rejectedQuantity.toString(),
          inspectedAt: inspection.inspectedAt.toISOString(),
          notes,
        },
      },
      verifiedFacts: [
        `Inspection ${inspection.inspectionNumber}: outcome=${inspection.outcome}, inspected=${inspection.inspectedQuantity.toString()}, rejected=${inspection.rejectedQuantity.toString()}`,
      ],
      calculatedMetrics: [],
      sources: [
        {
          entityType: 'QualityInspection',
          entityId: inspection.id,
          label: `Quality Inspection ${inspection.inspectionNumber}`,
          module: 'quality',
          retrievedAt,
        },
      ],
      missingInformation: [],
      retrievedAt,
    };
  },
};

export const qualityTools = [getQualitySummaryTool, getQualityInspectionDetailsTool];
