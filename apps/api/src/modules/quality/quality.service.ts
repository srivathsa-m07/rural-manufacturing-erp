import type { Prisma, QualityOutcome } from '@prisma/client';
import { recordAuditLog } from '../../lib/audit.js';
import { BadRequestError, NotFoundError } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';

export async function listQualityInspections(
  pagination: { skip: number; pageSize: number },
  filters?: { productionBatchId?: string; outcome?: QualityOutcome },
) {
  const where: Prisma.QualityInspectionWhereInput = {
    ...(filters?.productionBatchId ? { productionBatchId: filters.productionBatchId } : {}),
    ...(filters?.outcome ? { outcome: filters.outcome } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.qualityInspection.findMany({
      where,
      skip: pagination.skip,
      take: pagination.pageSize,
      orderBy: { createdAt: 'desc' },
      include: { productionBatch: true },
    }),
    prisma.qualityInspection.count({ where }),
  ]);

  return { items, total };
}

export async function createQualityInspection(
  input: {
    inspectionNumber: string;
    productionBatchId: string;
    outcome: QualityOutcome;
    inspectedQuantity: Prisma.Decimal;
    rejectedQuantity: Prisma.Decimal;
    notes?: string;
  },
  actorId: string,
) {
  if (input.rejectedQuantity.gt(input.inspectedQuantity)) {
    throw new BadRequestError('Rejected quantity cannot exceed inspected quantity.');
  }

  return prisma.$transaction(async (tx) => {
    const batch = await tx.productionBatch.findUnique({
      where: { id: input.productionBatchId },
    });
    if (!batch) {
      throw new NotFoundError('Production batch not found.');
    }

    const inspection = await tx.qualityInspection.create({
      data: {
        inspectionNumber: input.inspectionNumber,
        productionBatchId: input.productionBatchId,
        outcome: input.outcome,
        inspectedQuantity: input.inspectedQuantity,
        rejectedQuantity: input.rejectedQuantity,
        ...(input.notes ? { notes: input.notes } : {}),
      },
      include: { productionBatch: true },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'QualityInspection',
      entityId: inspection.id,
      action: 'CREATE',
      changes: {
        inspectionNumber: inspection.inspectionNumber,
        outcome: inspection.outcome,
      },
    });

    return inspection;
  });
}

export async function recordCorrectiveAction(
  id: string,
  correctiveAction: string,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.qualityInspection.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Quality inspection not found.');
    }

    const updated = await tx.qualityInspection.update({
      where: { id },
      data: {
        notes: existing.notes
          ? `${existing.notes}\n[Corrective Action]: ${correctiveAction}`
          : `[Corrective Action]: ${correctiveAction}`,
      },
      include: { productionBatch: true },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'QualityInspection',
      entityId: updated.id,
      action: 'UPDATE',
      changes: { correctiveAction },
    });

    return updated;
  });
}
