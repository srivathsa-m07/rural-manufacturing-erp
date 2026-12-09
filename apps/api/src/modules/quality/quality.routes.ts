import type { QualityOutcome } from '@prisma/client';
import { Router, type NextFunction, type Response } from 'express';
import { parsePagination, sendSuccess } from '../../lib/http.js';
import {
  asRecord,
  optionalString,
  requireEnum,
  requireNonNegativeDecimal,
  requirePositiveDecimal,
  requireString,
} from '../../lib/validation.js';
import {
  requireAuth,
  requirePermission,
  type AuthenticatedRequest,
} from '../../middleware/auth.js';
import { PERMISSIONS } from '../auth/permissions.js';
import * as qualityService from './quality.service.js';

const QUALITY_OUTCOMES: readonly QualityOutcome[] = ['PENDING', 'PASSED', 'FAILED', 'REWORK'];

export function createQualityRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/inspections',
    requirePermission(PERMISSIONS.QUALITY_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const pagination = parsePagination(req.query);
        const productionBatchId = optionalString(req.query.productionBatchId, 'productionBatchId');
        const outcome =
          req.query.outcome !== undefined
            ? requireEnum(req.query.outcome, QUALITY_OUTCOMES, 'outcome')
            : undefined;
        const { items, total } = await qualityService.listQualityInspections(pagination, {
          ...(productionBatchId ? { productionBatchId } : {}),
          ...(outcome ? { outcome } : {}),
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
    '/inspections',
    requirePermission(PERMISSIONS.QUALITY_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const notes = optionalString(body.notes, 'notes');
        const inspection = await qualityService.createQualityInspection(
          {
            inspectionNumber: requireString(body.inspectionNumber, 'inspectionNumber'),
            productionBatchId: requireString(body.productionBatchId, 'productionBatchId'),
            outcome: requireEnum(body.outcome, QUALITY_OUTCOMES, 'outcome'),
            inspectedQuantity: requirePositiveDecimal(body.inspectedQuantity, 'inspectedQuantity'),
            rejectedQuantity:
              body.rejectedQuantity !== undefined
                ? requireNonNegativeDecimal(body.rejectedQuantity, 'rejectedQuantity')
                : requireNonNegativeDecimal(0, 'rejectedQuantity'),
            ...(notes ? { notes } : {}),
          },
          req.authUser?.id ?? '',
        );
        sendSuccess(res, inspection, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id/corrective-action',
    requirePermission(PERMISSIONS.QUALITY_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const correctiveAction = requireString(body.correctiveAction, 'correctiveAction');
        const updated = await qualityService.recordCorrectiveAction(
          requireString(req.params.id, 'id'),
          correctiveAction,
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
