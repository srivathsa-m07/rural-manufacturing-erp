import type { ProductionBatchStatus, ProductionPlanStatus } from '@prisma/client';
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
import * as productionService from './production.service.js';

const PLAN_STATUSES: readonly ProductionPlanStatus[] = [
  'DRAFT',
  'SCHEDULED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
];

const BATCH_STATUSES: readonly ProductionBatchStatus[] = [
  'PLANNED',
  'IN_PROGRESS',
  'COMPLETED',
  'HOLD',
  'CANCELLED',
];

export function createProductionRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/plans',
    requirePermission(PERMISSIONS.PRODUCTION_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const pagination = parsePagination(req.query);
        const status =
          req.query.status !== undefined
            ? requireEnum(req.query.status, PLAN_STATUSES, 'status')
            : undefined;
        const clusterId = optionalString(req.query.clusterId, 'clusterId');
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const { items, total } = await productionService.listProductionPlans(
          pagination,
          principal,
          {
            ...(status ? { status } : {}),
            ...(clusterId ? { clusterId } : {}),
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

  router.post(
    '/plans',
    requirePermission(PERMISSIONS.PRODUCTION_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const clusterId = optionalString(body.clusterId, 'clusterId');
        const salesOrderId = optionalString(body.salesOrderId, 'salesOrderId');
        const plannedStartDate = optionalDate(body.plannedStartDate, 'plannedStartDate');
        const plannedEndDate = optionalDate(body.plannedEndDate, 'plannedEndDate');
        const notes = optionalString(body.notes, 'notes');
        const principal = req.authUser ?? { clusterId: null, permissions: [] };

        const plan = await productionService.createProductionPlan(
          {
            planNumber: requireString(body.planNumber, 'planNumber'),
            ...(clusterId ? { clusterId } : {}),
            ...(salesOrderId ? { salesOrderId } : {}),
            ...(plannedStartDate ? { plannedStartDate } : {}),
            ...(plannedEndDate ? { plannedEndDate } : {}),
            ...(notes ? { notes } : {}),
          },
          principal,
          req.authUser?.id ?? '',
        );
        sendSuccess(res, plan, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/batches',
    requirePermission(PERMISSIONS.PRODUCTION_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const clusterId = optionalString(body.clusterId, 'clusterId');
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const batch = await productionService.createProductionBatch(
          {
            batchNumber: requireString(body.batchNumber, 'batchNumber'),
            productionPlanId: requireString(body.productionPlanId, 'productionPlanId'),
            productId: requireString(body.productId, 'productId'),
            ...(clusterId ? { clusterId } : {}),
            targetQuantity: requirePositiveDecimal(body.targetQuantity, 'targetQuantity'),
          },
          principal,
          req.authUser?.id ?? '',
        );
        sendSuccess(res, batch, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/batches/:id/status',
    requirePermission(PERMISSIONS.PRODUCTION_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const status = requireEnum(body.status, BATCH_STATUSES, 'status');
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const updated = await productionService.transitionBatchStatus(
          requireParamId(req.params.id),
          status,
          principal,
          req.authUser?.id ?? '',
        );
        sendSuccess(res, updated, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/batches/:id/issue-material',
    requirePermission(PERMISSIONS.PRODUCTION_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const notes = optionalString(body.notes, 'notes');
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const movement = await productionService.issueMaterialToBatch(
          {
            productionBatchId: requireParamId(req.params.id),
            rawMaterialId: requireString(body.rawMaterialId, 'rawMaterialId'),
            locationId: requireString(body.locationId, 'locationId'),
            quantity: requirePositiveDecimal(body.quantity, 'quantity'),
            ...(notes ? { notes } : {}),
          },
          principal,
          req.authUser?.id ?? '',
        );
        sendSuccess(res, movement, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/assignments',
    requirePermission(PERMISSIONS.PRODUCTION_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const assignment = await productionService.createWorkAssignment(
          {
            productionBatchId: requireString(body.productionBatchId, 'productionBatchId'),
            artisanId: requireString(body.artisanId, 'artisanId'),
            assignedQuantity: requirePositiveDecimal(body.assignedQuantity, 'assignedQuantity'),
          },
          principal,
          req.authUser?.id ?? '',
        );
        sendSuccess(res, assignment, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/work-logs',
    requirePermission(PERMISSIONS.PRODUCTION_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const notes = optionalString(body.notes, 'notes');
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const log = await productionService.recordWorkLog(
          {
            workAssignmentId: requireString(body.workAssignmentId, 'workAssignmentId'),
            workDate: requireDate(body.workDate, 'workDate'),
            quantityCompleted: requirePositiveDecimal(body.quantityCompleted, 'quantityCompleted'),
            ...(body.hoursWorked !== undefined
              ? { hoursWorked: requirePositiveDecimal(body.hoursWorked, 'hoursWorked') }
              : {}),
            ...(notes ? { notes } : {}),
          },
          principal,
          req.authUser?.id ?? '',
        );
        sendSuccess(res, log, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/plans/:id/status',
    requirePermission(PERMISSIONS.PRODUCTION_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const status = requireEnum(body.status, PLAN_STATUSES, 'status');
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const updated = await productionService.transitionPlanStatus(
          requireParamId(req.params.id),
          status,
          principal,
          req.authUser?.id ?? '',
        );
        sendSuccess(res, updated, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/assignments',
    requirePermission(PERMISSIONS.PRODUCTION_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const pagination = parsePagination(req.query);
        const productionBatchId = optionalString(req.query.productionBatchId, 'productionBatchId');
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const { items, total } = await productionService.listWorkAssignments(
          pagination,
          principal,
          {
            ...(productionBatchId ? { productionBatchId } : {}),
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
    '/work-logs',
    requirePermission(PERMISSIONS.PRODUCTION_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const pagination = parsePagination(req.query);
        const productionBatchId = optionalString(req.query.productionBatchId, 'productionBatchId');
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const { items, total } = await productionService.listWorkLogs(pagination, principal, {
          ...(productionBatchId ? { productionBatchId } : {}),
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

  return router;
}
