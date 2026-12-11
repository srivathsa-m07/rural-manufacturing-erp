import {
  Prisma,
  type ProductionBatchStatus,
  type ProductionPlanStatus,
  type WorkAssignmentStatus,
} from '@prisma/client';
import { recordAuditLog } from '../../lib/audit.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  type PaginationParams,
} from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import {
  assertClusterAccess,
  resolveClusterScope,
  type ClusterScopedPrincipal,
} from '../auth/permissions.js';
import { postInventoryMovementInTx } from '../inventory/inventory.service.js';

export const ALLOWED_PLAN_TRANSITIONS: Readonly<
  Record<ProductionPlanStatus, readonly ProductionPlanStatus[]>
> = {
  DRAFT: ['SCHEDULED', 'CANCELLED'],
  SCHEDULED: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export const ALLOWED_BATCH_TRANSITIONS: Readonly<
  Record<ProductionBatchStatus, readonly ProductionBatchStatus[]>
> = {
  PLANNED: ['IN_PROGRESS', 'HOLD', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'HOLD', 'CANCELLED'],
  HOLD: ['IN_PROGRESS', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export const ALLOWED_ASSIGNMENT_TRANSITIONS: Readonly<
  Record<WorkAssignmentStatus, readonly WorkAssignmentStatus[]>
> = {
  ASSIGNED: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export async function listProductionPlans(
  pagination: PaginationParams,
  principal: ClusterScopedPrincipal,
  filters: { status?: ProductionPlanStatus; clusterId?: string },
) {
  if (filters.clusterId) {
    assertClusterAccess(principal, filters.clusterId);
  }
  const scopedClusterId =
    filters.clusterId ??
    (principal.permissions.includes('cluster:read_all')
      ? undefined
      : (principal.clusterId ?? undefined));

  const where: Prisma.ProductionPlanWhereInput = {
    ...(filters.status ? { status: filters.status } : {}),
    ...(scopedClusterId ? { clusterId: scopedClusterId } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.productionPlan.findMany({
      where,
      include: {
        batches: { include: { product: true, cluster: true }, orderBy: { createdAt: 'desc' } },
        salesOrder: true,
        cluster: true,
      },
      skip: pagination.skip,
      take: pagination.take,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.productionPlan.count({ where }),
  ]);

  return { items, total };
}

export async function createProductionPlan(
  input: {
    planNumber: string;
    clusterId?: string;
    salesOrderId?: string;
    plannedStartDate?: Date;
    plannedEndDate?: Date;
    notes?: string;
  },
  principal: ClusterScopedPrincipal,
  actorId: string,
) {
  if (input.clusterId) {
    assertClusterAccess(principal, input.clusterId);
  }

  return prisma.$transaction(async (tx) => {
    const plan = await tx.productionPlan.create({
      data: {
        planNumber: input.planNumber,
        clusterId: input.clusterId ?? null,
        salesOrderId: input.salesOrderId ?? null,
        plannedStartDate: input.plannedStartDate ?? null,
        plannedEndDate: input.plannedEndDate ?? null,
        notes: input.notes ?? null,
      },
    });
    await recordAuditLog(tx, {
      actorId,
      entityType: 'ProductionPlan',
      entityId: plan.id,
      action: 'CREATE',
      changes: { planNumber: plan.planNumber },
    });
    return plan;
  });
}

export async function createProductionBatch(
  input: {
    batchNumber: string;
    productionPlanId: string;
    productId: string;
    clusterId?: string;
    targetQuantity: Prisma.Decimal;
  },
  principal: ClusterScopedPrincipal,
  actorId: string,
) {
  if (input.clusterId) {
    assertClusterAccess(principal, input.clusterId);
  }

  return prisma.$transaction(async (tx) => {
    const plan = await tx.productionPlan.findUnique({ where: { id: input.productionPlanId } });
    if (!plan) {
      throw new NotFoundError('Production plan not found.');
    }
    const product = await tx.product.findUnique({ where: { id: input.productId } });
    if (!product || !product.isActive) {
      throw new BadRequestError('Referenced product does not exist or is inactive.');
    }

    const batch = await tx.productionBatch.create({
      data: {
        batchNumber: input.batchNumber,
        productionPlanId: input.productionPlanId,
        productId: input.productId,
        clusterId: input.clusterId ?? plan.clusterId ?? null,
        targetQuantity: input.targetQuantity,
      },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'ProductionBatch',
      entityId: batch.id,
      action: 'CREATE',
      changes: { batchNumber: batch.batchNumber, targetQuantity: batch.targetQuantity.toString() },
    });

    return batch;
  });
}

export async function transitionBatchStatus(
  id: string,
  nextStatus: ProductionBatchStatus,
  principal: ClusterScopedPrincipal,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.productionBatch.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Production batch not found.');
    }
    if (existing.clusterId) {
      assertClusterAccess(principal, existing.clusterId);
    }

    if (!ALLOWED_BATCH_TRANSITIONS[existing.status].includes(nextStatus)) {
      throw new ConflictError(
        `Cannot transition batch from ${existing.status} to ${nextStatus}.`,
        'INVALID_STATUS_TRANSITION',
      );
    }

    const updated = await tx.productionBatch.update({
      where: { id },
      data: {
        status: nextStatus,
        ...(nextStatus === 'IN_PROGRESS' && !existing.startedAt ? { startedAt: new Date() } : {}),
        ...(nextStatus === 'COMPLETED' ? { completedAt: new Date() } : {}),
      },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'ProductionBatch',
      entityId: updated.id,
      action: 'STATUS_CHANGE',
      changes: { from: existing.status, to: nextStatus },
    });

    return updated;
  });
}

export async function createWorkAssignment(
  input: {
    productionBatchId: string;
    artisanId: string;
    assignedQuantity: Prisma.Decimal;
  },
  principal: ClusterScopedPrincipal,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const batch = await tx.productionBatch.findUnique({ where: { id: input.productionBatchId } });
    if (!batch) {
      throw new NotFoundError('Production batch not found.');
    }
    const artisan = await tx.artisan.findUnique({ where: { id: input.artisanId } });
    if (!artisan || !artisan.isActive) {
      throw new BadRequestError('Referenced artisan does not exist or is inactive.');
    }
    assertClusterAccess(principal, artisan.clusterId);

    const assignment = await tx.workAssignment.create({
      data: {
        productionBatchId: batch.id,
        artisanId: artisan.id,
        assignedQuantity: input.assignedQuantity,
      },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'WorkAssignment',
      entityId: assignment.id,
      action: 'CREATE',
      changes: {
        productionBatchId: batch.id,
        artisanId: artisan.id,
        assignedQuantity: assignment.assignedQuantity.toString(),
      },
    });

    return assignment;
  });
}

export async function recordWorkLog(
  input: {
    workAssignmentId: string;
    workDate: Date;
    quantityCompleted: Prisma.Decimal;
    hoursWorked?: Prisma.Decimal;
    notes?: string;
  },
  principal: ClusterScopedPrincipal,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const assignment = await tx.workAssignment.findUnique({
      where: { id: input.workAssignmentId },
      include: { artisan: true },
    });
    if (!assignment) {
      throw new NotFoundError('Work assignment not found.');
    }
    if (assignment.status === 'CANCELLED' || assignment.status === 'COMPLETED') {
      throw new ConflictError(
        `Cannot log work against an assignment in status ${assignment.status}.`,
        'INVALID_STATUS',
      );
    }
    assertClusterAccess(principal, assignment.artisan.clusterId);

    const workLog = await tx.workLog.create({
      data: {
        workAssignmentId: assignment.id,
        artisanId: assignment.artisanId,
        productionBatchId: assignment.productionBatchId,
        workDate: input.workDate,
        quantityCompleted: input.quantityCompleted,
        hoursWorked: input.hoursWorked ?? null,
        notes: input.notes ?? null,
      },
    });

    await tx.productionBatch.update({
      where: { id: assignment.productionBatchId },
      data: { producedQuantity: { increment: input.quantityCompleted } },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'WorkLog',
      entityId: workLog.id,
      action: 'CREATE',
      changes: {
        workAssignmentId: assignment.id,
        quantityCompleted: workLog.quantityCompleted.toString(),
      },
    });

    return workLog;
  });
}

export async function issueMaterialToBatch(
  input: {
    productionBatchId: string;
    rawMaterialId: string;
    locationId: string;
    quantity: Prisma.Decimal;
    notes?: string;
  },
  principal: ClusterScopedPrincipal,
  actorId: string,
) {
  return prisma.$transaction(
    async (tx) => {
      const batch = await tx.productionBatch.findUnique({ where: { id: input.productionBatchId } });
      if (!batch) {
        throw new NotFoundError('Production batch not found.');
      }
      if (batch.clusterId) {
        assertClusterAccess(principal, batch.clusterId);
      }
      if (batch.status === 'CANCELLED' || batch.status === 'COMPLETED') {
        throw new ConflictError(
          `Cannot issue material to a batch in status ${batch.status}.`,
          'INVALID_STATUS',
        );
      }

      return postInventoryMovementInTx(
        tx,
        {
          movementType: 'ISSUE',
          itemType: 'RAW_MATERIAL',
          rawMaterialId: input.rawMaterialId,
          locationId: input.locationId,
          quantityDelta: input.quantity.neg(),
          referenceType: 'ProductionBatch',
          referenceId: batch.id,
          ...(input.notes ? { notes: input.notes } : {}),
        },
        actorId,
      );
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

export async function transitionPlanStatus(
  id: string,
  nextStatus: ProductionPlanStatus,
  principal: ClusterScopedPrincipal,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.productionPlan.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Production plan not found.');
    }
    if (existing.clusterId) {
      assertClusterAccess(principal, existing.clusterId);
    }
    if (!ALLOWED_PLAN_TRANSITIONS[existing.status].includes(nextStatus)) {
      throw new ConflictError(
        `Cannot transition plan from ${existing.status} to ${nextStatus}.`,
        'INVALID_STATUS_TRANSITION',
      );
    }
    const updated = await tx.productionPlan.update({
      where: { id },
      data: { status: nextStatus },
    });
    await recordAuditLog(tx, {
      actorId,
      entityType: 'ProductionPlan',
      entityId: updated.id,
      action: 'STATUS_CHANGE',
      changes: { from: existing.status, to: nextStatus },
    });
    return updated;
  });
}

export async function listWorkAssignments(
  pagination: PaginationParams,
  principal: ClusterScopedPrincipal,
  filters: { productionBatchId?: string },
) {
  const scope = resolveClusterScope(principal);
  if (scope.mode === 'DENIED') {
    return { items: [], total: 0 };
  }
  const where: Prisma.WorkAssignmentWhereInput = {
    ...(filters.productionBatchId ? { productionBatchId: filters.productionBatchId } : {}),
    ...(scope.mode === 'CLUSTER' ? { productionBatch: { clusterId: scope.clusterId } } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.workAssignment.findMany({
      where,
      include: {
        artisan: { select: { id: true, artisanCode: true, fullName: true } },
        productionBatch: {
          select: {
            id: true,
            batchNumber: true,
            product: { select: { sku: true, name: true } },
            cluster: { select: { code: true, name: true } },
          },
        },
        workLogs: { select: { id: true, quantityCompleted: true } },
      },
      skip: pagination.skip,
      take: pagination.take,
      orderBy: { assignedAt: 'desc' },
    }),
    prisma.workAssignment.count({ where }),
  ]);

  return { items, total };
}

export async function listWorkLogs(
  pagination: PaginationParams,
  principal: ClusterScopedPrincipal,
  filters: { productionBatchId?: string },
) {
  const scope = resolveClusterScope(principal);
  if (scope.mode === 'DENIED') {
    return { items: [], total: 0 };
  }
  const where: Prisma.WorkLogWhereInput = {
    ...(filters.productionBatchId ? { productionBatchId: filters.productionBatchId } : {}),
    ...(scope.mode === 'CLUSTER' ? { productionBatch: { clusterId: scope.clusterId } } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.workLog.findMany({
      where,
      include: {
        artisan: { select: { id: true, artisanCode: true, fullName: true } },
        productionBatch: { select: { id: true, batchNumber: true } },
        workAssignment: { select: { id: true, assignedQuantity: true, status: true } },
      },
      skip: pagination.skip,
      take: pagination.take,
      orderBy: { workDate: 'desc' },
    }),
    prisma.workLog.count({ where }),
  ]);

  return { items, total };
}
