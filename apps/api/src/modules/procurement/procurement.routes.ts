import type { PurchaseOrderStatus } from '@prisma/client';
import { Router, type NextFunction, type Response } from 'express';
import { parsePagination, sendSuccess } from '../../lib/http.js';
import {
  asRecord,
  optionalDate,
  optionalString,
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
import * as procurementService from './procurement.service.js';

const PO_STATUSES: readonly PurchaseOrderStatus[] = [
  'DRAFT',
  'ISSUED',
  'PARTIALLY_RECEIVED',
  'RECEIVED',
  'CANCELLED',
];

export function createSuppliersRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    requirePermission(PERMISSIONS.PROCUREMENT_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const pagination = parsePagination(req.query);
        const search = optionalString(req.query.search, 'search');
        const { items, total } = await procurementService.listSuppliers(pagination, search);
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
    requirePermission(PERMISSIONS.PROCUREMENT_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const contactName = optionalString(body.contactName, 'contactName');
        const phone = optionalString(body.phone, 'phone');
        const email = optionalString(body.email, 'email');
        const address = optionalString(body.address, 'address');
        const supplier = await procurementService.createSupplier(
          {
            code: requireString(body.code, 'code'),
            name: requireString(body.name, 'name'),
            ...(contactName ? { contactName } : {}),
            ...(phone ? { phone } : {}),
            ...(email ? { email } : {}),
            ...(address ? { address } : {}),
          },
          req.authUser?.id ?? '',
        );
        sendSuccess(res, supplier, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  return router;
}

export function createPurchaseOrdersRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    requirePermission(PERMISSIONS.PROCUREMENT_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const pagination = parsePagination(req.query);
        const status =
          req.query.status !== undefined
            ? requireEnum(req.query.status, PO_STATUSES, 'status')
            : undefined;
        const supplierId = optionalString(req.query.supplierId, 'supplierId');
        const { items, total } = await procurementService.listPurchaseOrders(pagination, {
          ...(status ? { status } : {}),
          ...(supplierId ? { supplierId } : {}),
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
    requirePermission(PERMISSIONS.PROCUREMENT_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const rawItems = Array.isArray(body.items) ? body.items : [];
        const items = rawItems.map((raw, idx) => {
          const item = asRecord(raw);
          return {
            rawMaterialId: requireString(item.rawMaterialId, `items[${String(idx)}].rawMaterialId`),
            orderedQuantity: requirePositiveDecimal(
              item.orderedQuantity,
              `items[${String(idx)}].orderedQuantity`,
            ),
            ...(item.unitCost !== undefined
              ? {
                  unitCost: requirePositiveDecimal(item.unitCost, `items[${String(idx)}].unitCost`),
                }
              : {}),
          };
        });
        const expectedDate = optionalDate(body.expectedDate, 'expectedDate');
        const notes = optionalString(body.notes, 'notes');
        const po = await procurementService.createPurchaseOrder(
          {
            poNumber: requireString(body.poNumber, 'poNumber'),
            supplierId: requireString(body.supplierId, 'supplierId'),
            ...(expectedDate ? { expectedDate } : {}),
            ...(notes ? { notes } : {}),
            items,
          },
          req.authUser?.id ?? '',
        );
        sendSuccess(res, po, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id/status',
    requirePermission(PERMISSIONS.PROCUREMENT_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const status = requireEnum(body.status, PO_STATUSES, 'status');
        const updated = await procurementService.transitionPurchaseOrderStatus(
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
    '/goods-receipts',
    requirePermission(PERMISSIONS.PROCUREMENT_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const rawItems = Array.isArray(body.items) ? body.items : [];
        const items = rawItems.map((raw, idx) => {
          const item = asRecord(raw);
          return {
            purchaseOrderItemId: requireString(
              item.purchaseOrderItemId,
              `items[${String(idx)}].purchaseOrderItemId`,
            ),
            receivedQuantity: requirePositiveDecimal(
              item.receivedQuantity,
              `items[${String(idx)}].receivedQuantity`,
            ),
          };
        });
        const notes = optionalString(body.notes, 'notes');
        const receipt = await procurementService.recordGoodsReceipt(
          {
            receiptNumber: requireString(body.receiptNumber, 'receiptNumber'),
            purchaseOrderId: requireString(body.purchaseOrderId, 'purchaseOrderId'),
            locationId: requireString(body.locationId, 'locationId'),
            ...(notes ? { notes } : {}),
            items,
          },
          req.authUser?.id ?? '',
        );
        sendSuccess(res, receipt, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  return router;
}
