import { Router, type NextFunction, type Response } from 'express';
import { NotFoundError, sendSuccess } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { requireParamId } from '../../lib/validation.js';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.js';
import { PERMISSIONS } from '../auth/permissions.js';

export function createNotificationsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.authUser?.id ?? '';
      const items = await prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
      sendSuccess(res, items, 200);
    } catch (err: unknown) {
      next(err);
    }
  });

  router.patch(
    '/:id/read',
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = requireParamId(req.params.id);
        const userId = req.authUser?.id ?? '';
        const existing = await prisma.notification.findFirst({ where: { id, userId } });
        if (!existing) {
          throw new NotFoundError('Notification not found.');
        }
        const updated = await prisma.notification.update({
          where: { id },
          data: { isRead: true },
        });
        sendSuccess(res, updated, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/read-all',
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await prisma.notification.updateMany({
          where: { userId: req.authUser?.id ?? '', isRead: false },
          data: { isRead: true },
        });
        sendSuccess(res, { updatedCount: result.count }, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/read-all',
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await prisma.notification.updateMany({
          where: { userId: req.authUser?.id ?? '', isRead: false },
          data: { isRead: true },
        });
        sendSuccess(res, { updatedCount: result.count }, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get('/summary', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const perms = req.authUser?.permissions ?? [];
      const alerts: Array<{ kind: string; count: number; label: string }> = [];

      if (perms.includes(PERMISSIONS.ORDERS_READ)) {
        const count = await prisma.salesOrder.count({ where: { status: 'DRAFT' } });
        if (count > 0) alerts.push({ kind: 'orders', count, label: 'Draft sales orders' });
      }
      if (perms.includes(PERMISSIONS.PROCUREMENT_READ)) {
        const count = await prisma.purchaseOrder.count({ where: { status: 'DRAFT' } });
        if (count > 0) alerts.push({ kind: 'procurement', count, label: 'Draft purchase orders' });
      }
      if (perms.includes(PERMISSIONS.QUALITY_READ)) {
        const count = await prisma.qualityInspection.count({ where: { outcome: 'PENDING' } });
        if (count > 0)
          alerts.push({ kind: 'quality', count, label: 'Pending quality inspections' });
      }
      if (perms.includes(PERMISSIONS.PAYMENTS_READ)) {
        const count = await prisma.artisanEarning.count({ where: { status: 'PENDING' } });
        if (count > 0) alerts.push({ kind: 'payments', count, label: 'Pending artisan earnings' });
      }

      sendSuccess(res, { totalAlerts: alerts.reduce((s, a) => s + a.count, 0), alerts }, 200);
    } catch (err: unknown) {
      next(err);
    }
  });

  return router;
}
