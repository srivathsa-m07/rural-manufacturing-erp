import type { AttendanceStatus, EarningStatus, RateBasis } from '@prisma/client';
import { Router, type NextFunction, type Response } from 'express';
import { parsePagination, sendSuccess } from '../../lib/http.js';
import {
  asRecord,
  optionalDate,
  optionalString,
  requireDate,
  requireEnum,
  requireParamId,
  requirePositiveDecimal,
  requireString,
} from '../../lib/validation.js';
import {
  requireAuth,
  requirePermission,
  type AuthenticatedRequest,
} from '../../middleware/auth.js';
import { PERMISSIONS } from '../auth/permissions.js';
import * as artisansService from './artisans.service.js';

const ATTENDANCE_STATUSES: readonly AttendanceStatus[] = ['PRESENT', 'ABSENT', 'HALF_DAY', 'LEAVE'];
const RATE_BASES: readonly RateBasis[] = ['PER_UNIT', 'PER_HOUR', 'PER_DAY'];
const EARNING_STATUSES: readonly EarningStatus[] = ['PENDING', 'APPROVED', 'PAID', 'CANCELLED'];

export function createArtisansRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    requirePermission(PERMISSIONS.ARTISANS_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const pagination = parsePagination(req.query);
        const clusterId = optionalString(req.query.clusterId, 'clusterId');
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const { items, total } = await artisansService.listArtisans(pagination, principal, {
          ...(clusterId ? { clusterId } : {}),
        });
        sendSuccess(res, items, 200, {
          page: pagination.page,
          pageSize: pagination.pageSize,
          total,
          totalPages: Math.ceil(total / pagination.pageSize),
        });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/',
    requirePermission(PERMISSIONS.ARTISANS_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const artisan = await artisansService.createArtisan(
          {
            artisanCode: requireString(body.artisanCode, 'artisanCode'),
            fullName: requireString(body.fullName, 'fullName'),
            clusterId: requireString(body.clusterId, 'clusterId'),
          },
          principal,
          req.authUser?.id ?? '',
        );
        sendSuccess(res, artisan, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/attendance',
    requirePermission(PERMISSIONS.ARTISANS_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const notes = optionalString(body.notes, 'notes');
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const record = await artisansService.recordAttendance(
          {
            artisanId: requireString(body.artisanId, 'artisanId'),
            attendanceDate: requireDate(body.attendanceDate, 'attendanceDate'),
            status: requireEnum(body.status, ATTENDANCE_STATUSES, 'status'),
            ...(notes ? { notes } : {}),
          },
          principal,
          req.authUser?.id ?? '',
        );
        sendSuccess(res, record, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/work-rates',
    requirePermission(PERMISSIONS.PAYMENTS_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const clusterId = optionalString(body.clusterId, 'clusterId');
        const productId = optionalString(body.productId, 'productId');
        const effectiveTo = optionalDate(body.effectiveTo, 'effectiveTo');
        const rate = await artisansService.createWorkRate(
          {
            ...(clusterId ? { clusterId } : {}),
            ...(productId ? { productId } : {}),
            rateBasis: requireEnum(body.rateBasis, RATE_BASES, 'rateBasis'),
            rateAmount: requirePositiveDecimal(body.rateAmount, 'rateAmount'),
            effectiveFrom: requireDate(body.effectiveFrom, 'effectiveFrom'),
            ...(effectiveTo ? { effectiveTo } : {}),
          },
          req.authUser?.id ?? '',
        );
        sendSuccess(res, rate, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/earnings',
    requirePermission(PERMISSIONS.PAYMENTS_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const workLogId = optionalString(body.workLogId, 'workLogId');
        const earning = await artisansService.createArtisanEarning(
          {
            artisanId: requireString(body.artisanId, 'artisanId'),
            ...(workLogId ? { workLogId } : {}),
            workRateId: requireString(body.workRateId, 'workRateId'),
            quantityOrUnits: requirePositiveDecimal(body.quantityOrUnits, 'quantityOrUnits'),
            earnedDate: requireDate(body.earnedDate, 'earnedDate'),
          },
          req.authUser?.id ?? '',
        );
        sendSuccess(res, earning, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/earnings/:id/status',
    requirePermission(PERMISSIONS.PAYMENTS_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const status = requireEnum(body.status, EARNING_STATUSES, 'status');
        const updated = await artisansService.transitionEarningStatus(
          requireParamId(req.params.id),
          status,
          req.authUser?.id ?? '',
        );
        sendSuccess(res, updated, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/payments',
    requirePermission(PERMISSIONS.PAYMENTS_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const rawIds = Array.isArray(body.earningIds) ? body.earningIds : [];
        const earningIds = rawIds.map((id, idx) => requireString(id, `earningIds[${String(idx)}]`));
        const notes = optionalString(body.notes, 'notes');
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const payment = await artisansService.createPaymentRecord(
          {
            paymentReference: requireString(body.paymentReference, 'paymentReference'),
            artisanId: requireString(body.artisanId, 'artisanId'),
            earningIds,
            ...(notes ? { notes } : {}),
          },
          principal,
          req.authUser?.id ?? '',
        );
        sendSuccess(res, payment, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/attendance',
    requirePermission(PERMISSIONS.ARTISANS_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const pagination = parsePagination(req.query);
        const artisanId = optionalString(req.query.artisanId, 'artisanId');
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const { items, total } = await artisansService.listAttendanceRecords(
          pagination,
          principal,
          {
            ...(artisanId ? { artisanId } : {}),
          },
        );
        sendSuccess(res, items, 200, {
          page: pagination.page,
          pageSize: pagination.pageSize,
          total,
          totalPages: Math.ceil(total / pagination.pageSize),
        });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/work-rates',
    requirePermission(PERMISSIONS.ARTISANS_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const pagination = parsePagination(req.query);
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const { items, total } = await artisansService.listWorkRates(pagination, principal);
        sendSuccess(res, items, 200, {
          page: pagination.page,
          pageSize: pagination.pageSize,
          total,
          totalPages: Math.ceil(total / pagination.pageSize),
        });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/earnings',
    requirePermission(PERMISSIONS.PAYMENTS_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const pagination = parsePagination(req.query);
        const artisanId = optionalString(req.query.artisanId, 'artisanId');
        const status =
          req.query.status !== undefined
            ? requireEnum(req.query.status, EARNING_STATUSES, 'status')
            : undefined;
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const { items, total } = await artisansService.listArtisanEarnings(pagination, principal, {
          ...(artisanId ? { artisanId } : {}),
          ...(status ? { status } : {}),
        });
        sendSuccess(res, items, 200, {
          page: pagination.page,
          pageSize: pagination.pageSize,
          total,
          totalPages: Math.ceil(total / pagination.pageSize),
        });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/payments',
    requirePermission(PERMISSIONS.PAYMENTS_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const pagination = parsePagination(req.query);
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const { items, total } = await artisansService.listPaymentRecords(pagination, principal);
        sendSuccess(res, items, 200, {
          page: pagination.page,
          pageSize: pagination.pageSize,
          total,
          totalPages: Math.ceil(total / pagination.pageSize),
        });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/payments/:id/process',
    requirePermission(PERMISSIONS.PAYMENTS_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const updated = await artisansService.processPaymentRecord(
          requireParamId(req.params.id),
          principal,
          req.authUser?.id ?? '',
        );
        sendSuccess(res, updated, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  return router;
}
