import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../../lib/prisma.js';
import { PERMISSIONS } from '../../auth/permissions.js';
import * as artisansService from '../../artisans/artisans.service.js';
import { resolveAiClusterScope } from '../safety/permission-guard.js';
import type { ErpToolDefinition } from './tool-registry.js';

const EARNING_STATUSES = ['PENDING', 'APPROVED', 'PAID', 'CANCELLED'] as const;

const artisanWorkSummarySchema = z.object({
  artisanQuery: z.string().trim().min(1).max(100).optional(),
  days: z.number().int().min(1).max(90).optional(),
  limit: z.number().int().min(1).max(20).optional(),
});

const earningsSummarySchema = z.object({
  status: z.enum(EARNING_STATUSES).optional(),
  artisanQuery: z.string().trim().min(1).max(100).optional(),
  limit: z.number().int().min(1).max(20).optional(),
});

export const getArtisanWorkSummaryTool: ErpToolDefinition<typeof artisanWorkSummarySchema> = {
  name: 'get_artisan_work_summary',
  description:
    'Retrieve artisan roster, daily attendance breakdown, and recent work log quantities/hours within your authorized cluster scope.',
  module: 'artisans',
  requiredPermissions: [PERMISSIONS.ARTISANS_READ],
  clusterScoped: true,
  inputSchema: artisanWorkSummarySchema,
  async execute(input, principal) {
    const retrievedAt = new Date().toISOString();
    const limit = input.limit ?? 15;
    const days = input.days ?? 30;
    const scope = resolveAiClusterScope(principal);
    if (scope.mode === 'DENIED') {
      return {
        summary: 'Cluster assignment or cluster:read_all is required for artisan data.',
        data: { artisans: [] },
        verifiedFacts: [],
        calculatedMetrics: [],
        sources: [],
        missingInformation: [
          'Artisan data requires an assigned artisan cluster or cluster:read_all permission.',
        ],
        retrievedAt,
      };
    }

    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const clusterFilter = scope.mode === 'CLUSTER' ? { clusterId: scope.clusterId } : {};

    const [rosterResult, attendanceGroups, workAgg, recentArtisans] = await Promise.all([
      artisansService.listArtisans(
        { page: 1, pageSize: limit, skip: 0, take: limit },
        principal,
        {},
      ),
      prisma.attendanceRecord.groupBy({
        by: ['status'],
        where: {
          ...clusterFilter,
          attendanceDate: { gte: since },
        },
        _count: { _all: true },
      }),
      prisma.workLog.aggregate({
        where: {
          workDate: { gte: since },
          artisan: clusterFilter,
        },
        _count: { _all: true },
        _sum: { quantityCompleted: true, hoursWorked: true },
      }),
      prisma.artisan.findMany({
        where: {
          ...clusterFilter,
          ...(input.artisanQuery
            ? {
                OR: [
                  { fullName: { contains: input.artisanQuery, mode: 'insensitive' } },
                  { artisanCode: { contains: input.artisanQuery, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        include: { cluster: true },
        orderBy: { createdAt: 'desc' },
        take: limit,
      }),
    ]);

    const serialized = recentArtisans.map((a) => ({
      id: a.id,
      artisanCode: a.artisanCode,
      fullName: a.fullName,
      clusterCode: a.cluster.code,
      clusterName: a.cluster.name,
      isActive: a.isActive,
    }));

    return {
      summary: `Found ${String(rosterResult.total)} artisan(s) in your authorized scope; over the last ${String(days)} day(s), ${String(workAgg._count._all)} work log(s) completed ${(workAgg._sum.quantityCompleted ?? new Prisma.Decimal(0)).toString()} unit(s).`,
      data: {
        totalArtisans: rosterResult.total,
        windowDays: days,
        attendanceByStatus: attendanceGroups.map((g) => ({
          status: g.status,
          count: g._count._all,
        })),
        workLogs: {
          count: workAgg._count._all,
          quantityCompleted: (workAgg._sum.quantityCompleted ?? new Prisma.Decimal(0)).toString(),
          hoursWorked: (workAgg._sum.hoursWorked ?? new Prisma.Decimal(0)).toString(),
        },
        artisans: serialized,
      },
      verifiedFacts: serialized.map(
        (a) =>
          `Artisan ${a.artisanCode} (${a.fullName}) — ${a.clusterName} (${a.isActive ? 'ACTIVE' : 'INACTIVE'})`,
      ),
      calculatedMetrics: [
        `Total artisans in scope: ${String(rosterResult.total)}`,
        ...attendanceGroups.map(
          (g) => `Attendance ${g.status} (${String(days)}d): ${String(g._count._all)}`,
        ),
        `Work logs (${String(days)}d): ${String(workAgg._count._all)} logs, ${(workAgg._sum.quantityCompleted ?? new Prisma.Decimal(0)).toString()} units`,
      ],
      sources: [
        {
          entityType: 'Artisan',
          label:
            scope.mode === 'CLUSTER'
              ? `Artisans, attendance & work logs (cluster ${scope.clusterId})`
              : 'Artisans, attendance & work logs (all clusters)',
          module: 'artisans',
          retrievedAt,
        },
      ],
      missingInformation: [],
      retrievedAt,
    };
  },
};

export const getEarningsSummaryTool: ErpToolDefinition<typeof earningsSummarySchema> = {
  name: 'get_earnings_summary',
  description:
    'Retrieve artisan earnings grouped by status (PENDING, APPROVED, PAID, CANCELLED) and recent earning entries within your cluster scope.',
  module: 'payments',
  requiredPermissions: [PERMISSIONS.PAYMENTS_READ],
  clusterScoped: true,
  inputSchema: earningsSummarySchema,
  async execute(input, principal) {
    const retrievedAt = new Date().toISOString();
    const limit = input.limit ?? 10;
    const scope = resolveAiClusterScope(principal);
    if (scope.mode === 'DENIED') {
      return {
        summary: 'Cluster assignment or cluster:read_all is required for earnings data.',
        data: { earnings: [] },
        verifiedFacts: [],
        calculatedMetrics: [],
        sources: [],
        missingInformation: [
          'Artisan earnings require an assigned artisan cluster or cluster:read_all permission.',
        ],
        retrievedAt,
      };
    }

    const artisanClusterWhere: Prisma.ArtisanWhereInput =
      scope.mode === 'CLUSTER' ? { clusterId: scope.clusterId } : {};

    const [statusGroups, earnings] = await Promise.all([
      prisma.artisanEarning.groupBy({
        by: ['status'],
        where: { artisan: artisanClusterWhere },
        _count: { _all: true },
        _sum: { grossAmount: true },
      }),
      prisma.artisanEarning.findMany({
        where: {
          ...(input.status ? { status: input.status } : {}),
          artisan: {
            ...artisanClusterWhere,
            ...(input.artisanQuery
              ? {
                  OR: [
                    { fullName: { contains: input.artisanQuery, mode: 'insensitive' } },
                    { artisanCode: { contains: input.artisanQuery, mode: 'insensitive' } },
                  ],
                }
              : {}),
          },
        },
        include: { artisan: true },
        orderBy: { earnedDate: 'desc' },
        take: limit,
      }),
    ]);

    const serialized = earnings.map((e) => ({
      id: e.id,
      artisanCode: e.artisan.artisanCode,
      artisanName: e.artisan.fullName,
      status: e.status,
      grossAmount: e.grossAmount.toString(),
      currency: e.currency,
      quantityOrUnits: e.quantityOrUnits.toString(),
      earnedDate: e.earnedDate.toISOString(),
    }));

    const unpaidGroups = statusGroups.filter(
      (g) => g.status === 'PENDING' || g.status === 'APPROVED',
    );
    const unpaidCount = unpaidGroups.reduce((sum, g) => sum + g._count._all, 0);
    const unpaidTotal = unpaidGroups
      .reduce(
        (sum, g) => sum.add(g._sum.grossAmount ?? new Prisma.Decimal(0)),
        new Prisma.Decimal(0),
      )
      .toString();

    return {
      summary: `Retrieved artisan earnings breakdown across ${String(statusGroups.length)} status bucket(s) in your authorized cluster scope (unpaid total: INR ${unpaidTotal}).`,
      data: {
        unpaidCount,
        unpaidTotal,
        byStatus: statusGroups.map((g) => ({
          status: g.status,
          count: g._count._all,
          grossAmount: (g._sum.grossAmount ?? new Prisma.Decimal(0)).toString(),
        })),
        earnings: serialized,
      },
      verifiedFacts: serialized.map(
        (e) =>
          `${e.artisanCode} (${e.artisanName}): ${e.status}, ${e.currency} ${e.grossAmount} on ${e.earnedDate.slice(0, 10)}`,
      ),
      calculatedMetrics: [
        `Unpaid earnings (PENDING + APPROVED): ${String(unpaidCount)} record(s), INR ${unpaidTotal}`,
        ...statusGroups.map(
          (g) =>
            `${g.status} earnings: ${String(g._count._all)} record(s), INR ${(g._sum.grossAmount ?? new Prisma.Decimal(0)).toString()}`,
        ),
      ],
      sources: [
        {
          entityType: 'ArtisanEarning',
          label:
            scope.mode === 'CLUSTER'
              ? `Artisan earnings (cluster ${scope.clusterId})`
              : 'Artisan earnings (all clusters)',
          module: 'payments',
          retrievedAt,
        },
      ],
      missingInformation: [],
      retrievedAt,
    };
  },
};

export const artisanTools = [getArtisanWorkSummaryTool, getEarningsSummaryTool];
