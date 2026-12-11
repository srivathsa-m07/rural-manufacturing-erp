import { Prisma, type AttendanceStatus, type EarningStatus, type RateBasis } from '@prisma/client';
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

export async function listArtisans(
  pagination: PaginationParams,
  principal: ClusterScopedPrincipal,
  filters: { clusterId?: string },
) {
  if (filters.clusterId) {
    assertClusterAccess(principal, filters.clusterId);
  }
  const scopedClusterId =
    filters.clusterId ??
    (principal.permissions.includes('cluster:read_all')
      ? undefined
      : (principal.clusterId ?? undefined));

  const where: Prisma.ArtisanWhereInput = {
    ...(scopedClusterId ? { clusterId: scopedClusterId } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.artisan.findMany({
      where,
      include: { cluster: true },
      skip: pagination.skip,
      take: pagination.take,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.artisan.count({ where }),
  ]);

  return { items, total };
}

export async function createArtisan(
  input: { artisanCode: string; fullName: string; clusterId: string },
  principal: ClusterScopedPrincipal,
  actorId: string,
) {
  assertClusterAccess(principal, input.clusterId);

  return prisma.$transaction(async (tx) => {
    const cluster = await tx.artisanCluster.findUnique({ where: { id: input.clusterId } });
    if (!cluster || !cluster.isActive) {
      throw new BadRequestError('Referenced artisan cluster does not exist or is inactive.');
    }

    const artisan = await tx.artisan.create({
      data: {
        artisanCode: input.artisanCode,
        fullName: input.fullName,
        clusterId: input.clusterId,
      },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'Artisan',
      entityId: artisan.id,
      action: 'CREATE',
      changes: { artisanCode: artisan.artisanCode, clusterId: artisan.clusterId },
    });

    return artisan;
  });
}

export async function recordAttendance(
  input: {
    artisanId: string;
    attendanceDate: Date;
    status: AttendanceStatus;
    notes?: string;
  },
  principal: ClusterScopedPrincipal,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const artisan = await tx.artisan.findUnique({ where: { id: input.artisanId } });
    if (!artisan || !artisan.isActive) {
      throw new BadRequestError('Referenced artisan does not exist or is inactive.');
    }
    assertClusterAccess(principal, artisan.clusterId);

    const record = await tx.attendanceRecord.create({
      data: {
        artisanId: artisan.id,
        clusterId: artisan.clusterId,
        attendanceDate: input.attendanceDate,
        status: input.status,
        notes: input.notes ?? null,
      },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'AttendanceRecord',
      entityId: record.id,
      action: 'CREATE',
      changes: { artisanId: artisan.id, status: record.status },
    });

    return record;
  });
}

export async function createWorkRate(
  input: {
    clusterId?: string;
    productId?: string;
    rateBasis: RateBasis;
    rateAmount: Prisma.Decimal;
    effectiveFrom: Date;
    effectiveTo?: Date;
  },
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const rate = await tx.workRate.create({
      data: {
        clusterId: input.clusterId ?? null,
        productId: input.productId ?? null,
        rateBasis: input.rateBasis,
        rateAmount: input.rateAmount,
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo ?? null,
      },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'WorkRate',
      entityId: rate.id,
      action: 'CREATE',
      changes: { rateBasis: rate.rateBasis, rateAmount: rate.rateAmount.toString() },
    });

    return rate;
  });
}

export async function createArtisanEarning(
  input: {
    artisanId: string;
    workLogId?: string;
    workRateId: string;
    quantityOrUnits: Prisma.Decimal;
    earnedDate: Date;
  },
  actorId: string,
) {
  return prisma.$transaction(
    async (tx) => {
      const artisan = await tx.artisan.findUnique({ where: { id: input.artisanId } });
      if (!artisan) {
        throw new NotFoundError('Artisan not found.');
      }

      const rate = await tx.workRate.findUnique({ where: { id: input.workRateId } });
      if (!rate || !rate.isActive) {
        throw new BadRequestError('Referenced work rate does not exist or is inactive.');
      }

      if (input.workLogId) {
        const workLog = await tx.workLog.findUnique({ where: { id: input.workLogId } });
        if (!workLog || workLog.artisanId !== artisan.id) {
          throw new BadRequestError('Referenced work log does not exist for this artisan.');
        }
        const existingForLog = await tx.artisanEarning.findUnique({
          where: { workLogId: input.workLogId },
        });
        if (existingForLog) {
          throw new ConflictError(
            'An earning record already exists for this work log.',
            'DUPLICATE_EARNING',
          );
        }
      }

      const grossAmount = input.quantityOrUnits.mul(rate.rateAmount).toDecimalPlaces(2);
      const earning = await tx.artisanEarning.create({
        data: {
          artisanId: artisan.id,
          workLogId: input.workLogId ?? null,
          workRateId: rate.id,
          appliedRateAmount: rate.rateAmount,
          quantityOrUnits: input.quantityOrUnits,
          grossAmount,
          currency: rate.currency,
          earnedDate: input.earnedDate,
        },
      });

      await recordAuditLog(tx, {
        actorId,
        entityType: 'ArtisanEarning',
        entityId: earning.id,
        action: 'CREATE',
        changes: {
          artisanId: artisan.id,
          appliedRateAmount: earning.appliedRateAmount.toString(),
          grossAmount: earning.grossAmount.toString(),
        },
      });

      return earning;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

export async function transitionEarningStatus(id: string, status: EarningStatus, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.artisanEarning.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Artisan earning record not found.');
    }
    if (existing.status === 'PAID' || existing.status === 'CANCELLED') {
      throw new ConflictError(
        `Cannot change earning status from ${existing.status}.`,
        'INVALID_STATUS_TRANSITION',
      );
    }

    const updated = await tx.artisanEarning.update({
      where: { id },
      data: { status },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'ArtisanEarning',
      entityId: updated.id,
      action: 'STATUS_CHANGE',
      changes: { from: existing.status, to: status },
    });

    return updated;
  });
}

export async function createPaymentRecord(
  input: {
    paymentReference: string;
    artisanId: string;
    earningIds: string[];
    notes?: string;
  },
  principal: ClusterScopedPrincipal,
  actorId: string,
) {
  if (input.earningIds.length === 0) {
    throw new BadRequestError('Payment record must reference at least one earning.');
  }

  return prisma.$transaction(
    async (tx) => {
      const artisan = await tx.artisan.findUnique({ where: { id: input.artisanId } });
      if (!artisan) {
        throw new NotFoundError('Artisan not found.');
      }
      assertClusterAccess(principal, artisan.clusterId);
      const earnings = await tx.artisanEarning.findMany({
        where: {
          id: { in: input.earningIds },
          artisanId: input.artisanId,
        },
      });

      if (earnings.length !== input.earningIds.length) {
        throw new BadRequestError('One or more earning records do not belong to this artisan.');
      }

      let totalAmount = new Prisma.Decimal(0);
      for (const earning of earnings) {
        if (
          earning.paymentId !== null ||
          earning.status === 'PAID' ||
          earning.status === 'CANCELLED'
        ) {
          throw new ConflictError(
            `Earning "${earning.id}" is already paid or ineligible for payment.`,
            'DUPLICATE_PAYMENT',
          );
        }
        totalAmount = totalAmount.add(earning.grossAmount);
      }

      const payment = await tx.paymentRecord.create({
        data: {
          paymentReference: input.paymentReference,
          artisanId: input.artisanId,
          totalAmount,
          status: 'PROCESSED',
          paidAt: new Date(),
          recordedById: actorId || null,
          notes: input.notes ?? null,
        },
      });

      await tx.artisanEarning.updateMany({
        where: { id: { in: input.earningIds } },
        data: { paymentId: payment.id, status: 'PAID' },
      });

      await recordAuditLog(tx, {
        actorId,
        entityType: 'PaymentRecord',
        entityId: payment.id,
        action: 'CREATE',
        changes: {
          paymentReference: payment.paymentReference,
          totalAmount: payment.totalAmount.toString(),
          earningCount: earnings.length,
        },
      });

      return payment;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

export async function listAttendanceRecords(
  pagination: PaginationParams,
  principal: ClusterScopedPrincipal,
  filters: { artisanId?: string },
) {
  const scope = resolveClusterScope(principal);
  if (scope.mode === 'DENIED') {
    return { items: [], total: 0 };
  }
  const where: Prisma.AttendanceRecordWhereInput = {
    ...(filters.artisanId ? { artisanId: filters.artisanId } : {}),
    ...(scope.mode === 'CLUSTER' ? { clusterId: scope.clusterId } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.attendanceRecord.findMany({
      where,
      include: {
        artisan: { select: { id: true, artisanCode: true, fullName: true } },
        cluster: { select: { id: true, code: true, name: true } },
      },
      skip: pagination.skip,
      take: pagination.take,
      orderBy: { attendanceDate: 'desc' },
    }),
    prisma.attendanceRecord.count({ where }),
  ]);

  return { items, total };
}

export async function listWorkRates(
  pagination: PaginationParams,
  principal: ClusterScopedPrincipal,
) {
  const scope = resolveClusterScope(principal);
  if (scope.mode === 'DENIED') {
    return { items: [], total: 0 };
  }
  const where: Prisma.WorkRateWhereInput =
    scope.mode === 'CLUSTER' ? { OR: [{ clusterId: scope.clusterId }, { clusterId: null }] } : {};

  const [items, total] = await Promise.all([
    prisma.workRate.findMany({
      where,
      include: {
        cluster: { select: { id: true, code: true, name: true } },
        product: { select: { id: true, sku: true, name: true } },
      },
      skip: pagination.skip,
      take: pagination.take,
      orderBy: [{ isActive: 'desc' }, { effectiveFrom: 'desc' }],
    }),
    prisma.workRate.count({ where }),
  ]);

  return { items, total };
}

export async function listArtisanEarnings(
  pagination: PaginationParams,
  principal: ClusterScopedPrincipal,
  filters: { status?: EarningStatus; artisanId?: string },
) {
  const scope = resolveClusterScope(principal);
  if (scope.mode === 'DENIED') {
    return { items: [], total: 0 };
  }
  const where: Prisma.ArtisanEarningWhereInput = {
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.artisanId ? { artisanId: filters.artisanId } : {}),
    ...(scope.mode === 'CLUSTER' ? { artisan: { clusterId: scope.clusterId } } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.artisanEarning.findMany({
      where,
      include: {
        artisan: {
          select: {
            id: true,
            artisanCode: true,
            fullName: true,
            cluster: { select: { code: true, name: true } },
          },
        },
        workRate: { select: { id: true, rateBasis: true, rateAmount: true } },
        payment: { select: { id: true, paymentReference: true, status: true } },
      },
      skip: pagination.skip,
      take: pagination.take,
      orderBy: { earnedDate: 'desc' },
    }),
    prisma.artisanEarning.count({ where }),
  ]);

  return { items, total };
}

export async function listPaymentRecords(
  pagination: PaginationParams,
  principal: ClusterScopedPrincipal,
) {
  const scope = resolveClusterScope(principal);
  if (scope.mode === 'DENIED') {
    return { items: [], total: 0 };
  }
  const where: Prisma.PaymentRecordWhereInput = {
    ...(scope.mode === 'CLUSTER' ? { artisan: { clusterId: scope.clusterId } } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.paymentRecord.findMany({
      where,
      include: {
        artisan: {
          select: {
            id: true,
            artisanCode: true,
            fullName: true,
            cluster: { select: { code: true, name: true } },
          },
        },
        earnings: { select: { id: true, grossAmount: true, earnedDate: true, status: true } },
      },
      skip: pagination.skip,
      take: pagination.take,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.paymentRecord.count({ where }),
  ]);

  return { items, total };
}

export async function processPaymentRecord(
  id: string,
  principal: ClusterScopedPrincipal,
  actorId: string,
) {
  return prisma.$transaction(
    async (tx) => {
      const existing = await tx.paymentRecord.findUnique({
        where: { id },
        include: { artisan: true },
      });
      if (!existing) {
        throw new NotFoundError('Payment record not found.');
      }
      assertClusterAccess(principal, existing.artisan.clusterId);
      if (existing.status !== 'PENDING') {
        throw new ConflictError(
          `Cannot process payment in status ${existing.status}.`,
          'INVALID_STATUS_TRANSITION',
        );
      }

      const updated = await tx.paymentRecord.update({
        where: { id },
        data: { status: 'PROCESSED', paidAt: new Date() },
      });

      await tx.artisanEarning.updateMany({
        where: { paymentId: id, status: { not: 'CANCELLED' } },
        data: { status: 'PAID' },
      });

      await recordAuditLog(tx, {
        actorId,
        entityType: 'PaymentRecord',
        entityId: updated.id,
        action: 'STATUS_CHANGE',
        changes: { from: existing.status, to: 'PROCESSED' },
      });

      return updated;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
