import { Router, type NextFunction, type Response } from 'express';
import {
  requireAuth,
  requirePermission,
  type AuthenticatedRequest,
} from '../../middleware/auth.js';
import { PERMISSIONS } from '../auth/permissions.js';
import { getStockSummary } from '../inventory/inventory.service.js';

export function createReportsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/stock.csv',
    requirePermission(PERMISSIONS.INVENTORY_READ),
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rows = await getStockSummary({});
        const header = 'itemType,rawMaterialId,productId,locationId,onHandQuantity';
        const lines = rows.map(
          (r) =>
            `${r.itemType},${r.rawMaterialId ?? ''},${r.productId ?? ''},${r.locationId},${r.onHandQuantity}`,
        );
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="stock-summary.csv"');
        res.status(200).send([header, ...lines].join('\n'));
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  return router;
}
