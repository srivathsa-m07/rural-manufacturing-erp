import { Router, type NextFunction, type Response } from 'express';
import { sendSuccess } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { requireString } from '../../lib/validation.js';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.js';
import { PERMISSIONS, resolveClusterScope } from '../auth/permissions.js';

export function createSearchRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const q = requireString(req.query.q, 'q');
      const perms = req.authUser?.permissions ?? [];
      const principal = req.authUser ?? { clusterId: null, permissions: perms };
      const clusterScope = resolveClusterScope(principal);
      const results: Record<string, unknown[]> = {};

      if (perms.includes(PERMISSIONS.ORDERS_READ)) {
        results.customers = await prisma.customer.findMany({
          where: {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { code: { contains: q, mode: 'insensitive' } },
            ],
          },
          select: { id: true, code: true, name: true },
          take: 5,
        });
        results.products = await prisma.product.findMany({
          where: {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { sku: { contains: q, mode: 'insensitive' } },
            ],
          },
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
          where: {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { code: { contains: q, mode: 'insensitive' } },
            ],
          },
          select: { id: true, code: true, name: true },
          take: 5,
        });
        results.purchaseOrders = await prisma.purchaseOrder.findMany({
          where: { poNumber: { contains: q, mode: 'insensitive' } },
          select: { id: true, poNumber: true, status: true },
          take: 5,
        });
      }

      if (perms.includes(PERMISSIONS.INVENTORY_READ)) {
        results.rawMaterials = await prisma.rawMaterial.findMany({
          where: {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { sku: { contains: q, mode: 'insensitive' } },
            ],
          },
          select: { id: true, sku: true, name: true },
          take: 5,
        });
      }

      if (perms.includes(PERMISSIONS.PRODUCTION_READ) && clusterScope.mode !== 'DENIED') {
        results.productionBatches = await prisma.productionBatch.findMany({
          where: {
            batchNumber: { contains: q, mode: 'insensitive' },
            ...(clusterScope.mode === 'CLUSTER' ? { clusterId: clusterScope.clusterId } : {}),
          },
          select: { id: true, batchNumber: true, status: true },
          take: 5,
        });
      }

      if (perms.includes(PERMISSIONS.ARTISANS_READ) && clusterScope.mode !== 'DENIED') {
        results.artisans = await prisma.artisan.findMany({
          where: {
            OR: [
              { fullName: { contains: q, mode: 'insensitive' } },
              { artisanCode: { contains: q, mode: 'insensitive' } },
            ],
            ...(clusterScope.mode === 'CLUSTER' ? { clusterId: clusterScope.clusterId } : {}),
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
