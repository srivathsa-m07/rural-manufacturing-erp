import { Router, type NextFunction, type Response } from 'express';
import { sendSuccess } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { requireString } from '../../lib/validation.js';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.js';
import { PERMISSIONS } from '../auth/permissions.js';

export function createSearchRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const q = requireString(req.query.q, 'q');
      const perms = req.authUser?.permissions ?? [];
      const results: Record<string, unknown[]> = {};

      if (perms.includes(PERMISSIONS.ORDERS_READ)) {
        results.customers = await prisma.customer.findMany({
          where: { name: { contains: q, mode: 'insensitive' } },
          select: { id: true, code: true, name: true },
          take: 5,
        });
        results.products = await prisma.product.findMany({
          where: { name: { contains: q, mode: 'insensitive' } },
          select: { id: true, sku: true, name: true },
          take: 5,
        });
        results.salesOrders = await prisma.salesOrder.findMany({
          where: { orderNumber: { contains: q, mode: 'insensitive' } },
          select: { id: true, orderNumber: true, status: true },
          take: 5,
        });
      }

      if (perms.includes(PERMISSIONS.PROCUREMENT_READ)) {
        results.suppliers = await prisma.supplier.findMany({
          where: { name: { contains: q, mode: 'insensitive' } },
          select: { id: true, code: true, name: true },
          take: 5,
        });
      }

      if (perms.includes(PERMISSIONS.ARTISANS_READ)) {
        const clusterScope = perms.includes(PERMISSIONS.CLUSTER_READ_ALL)
          ? undefined
          : (req.authUser?.clusterId ?? '__none__');
        results.artisans = await prisma.artisan.findMany({
          where: {
            fullName: { contains: q, mode: 'insensitive' },
            ...(clusterScope ? { clusterId: clusterScope } : {}),
          },
          select: { id: true, artisanCode: true, fullName: true },
          take: 5,
        });
      }

      sendSuccess(res, results, 200);
    } catch (err: unknown) {
      next(err);
    }
  });

  return router;
}
