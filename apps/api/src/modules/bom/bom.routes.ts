import { Router, type NextFunction, type Response } from 'express';
import { sendSuccess } from '../../lib/http.js';
import {
  asRecord,
  optionalString,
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
import * as bomService from './bom.service.js';

export function createBomRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    requirePermission(PERMISSIONS.PRODUCTION_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const productId = optionalString(req.query.productId, 'productId');
        const items = await bomService.listBomItems(productId);
        sendSuccess(res, items, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/',
    requirePermission(PERMISSIONS.PRODUCTION_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const item = await bomService.createBomItem(
          {
            productId: requireString(body.productId, 'productId'),
            rawMaterialId: requireString(body.rawMaterialId, 'rawMaterialId'),
            quantityPerUnit: requirePositiveDecimal(body.quantityPerUnit, 'quantityPerUnit'),
            wastagePercent:
              body.wastagePercent !== undefined
                ? requireNonNegativeDecimal(body.wastagePercent, 'wastagePercent')
                : requireNonNegativeDecimal(0, 'wastagePercent'),
          },
          req.authUser?.id ?? '',
        );
        sendSuccess(res, item, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/requirements',
    requirePermission(PERMISSIONS.PRODUCTION_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const productId = requireString(req.query.productId, 'productId');
        const quantity = requirePositiveDecimal(req.query.quantity, 'quantity');
        const requirements = await bomService.calculateBomRequirements(productId, quantity);
        sendSuccess(res, requirements, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  return router;
}
