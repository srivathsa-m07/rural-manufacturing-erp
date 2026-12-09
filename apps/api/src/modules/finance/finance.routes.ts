import { Router, type NextFunction, type Response } from 'express';
import { sendSuccess } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.js';
import { PERMISSIONS } from '../auth/permissions.js';

export function createFinanceRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/summary', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const perms = req.authUser?.permissions ?? [];
      const summary: Record<string, unknown> = { currency: 'INR' };

      if (perms.includes(PERMISSIONS.ORDERS_READ)) {
        const sales = await prisma.salesOrder.aggregate({
          where: { status: { not: 'CANCELLED' } },
          _sum: { totalAmount: true },
          _count: { _all: true },
        });
        summary.salesTotal = (sales._sum.totalAmount ?? 0).toString();
        summary.salesOrderCount = sales._count._all;
      }

      if (perms.includes(PERMISSIONS.PROCUREMENT_READ)) {
        const purchases = await prisma.purchaseOrder.aggregate({
          where: { status: { not: 'CANCELLED' } },
          _sum: { totalAmount: true },
          _count: { _all: true },
        });
        summary.procurementTotal = (purchases._sum.totalAmount ?? 0).toString();
        summary.purchaseOrderCount = purchases._count._all;
      }

      if (perms.includes(PERMISSIONS.PAYMENTS_READ)) {
        const [unpaid, paid] = await Promise.all([
          prisma.artisanEarning.aggregate({
            where: { status: { in: ['PENDING', 'APPROVED'] } },
            _sum: { grossAmount: true },
          }),
          prisma.paymentRecord.aggregate({
            where: { status: 'PROCESSED' },
            _sum: { totalAmount: true },
          }),
        ]);
        summary.unpaidArtisanEarnings = (unpaid._sum.grossAmount ?? 0).toString();
        summary.paidArtisanTotal = (paid._sum.totalAmount ?? 0).toString();
      }

      sendSuccess(res, summary, 200);
    } catch (err: unknown) {
      next(err);
    }
  });

  return router;
}
