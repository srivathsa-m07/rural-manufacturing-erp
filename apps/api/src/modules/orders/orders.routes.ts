import type { SalesOrderStatus } from '@prisma/client';
import { Router, type NextFunction, type Response } from 'express';
import { parsePagination, sendSuccess } from '../../lib/http.js';
import {
  asRecord,
  optionalBoolean,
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
import * as customersService from './customers.service.js';
import * as productsService from './products.service.js';
import * as salesOrdersService from './sales-orders.service.js';

const SALES_ORDER_STATUSES: readonly SalesOrderStatus[] = [
  'DRAFT',
  'CONFIRMED',
  'IN_PRODUCTION',
  'FULFILLED',
  'CANCELLED',
];

export function createCustomersRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    requirePermission(PERMISSIONS.ORDERS_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const pagination = parsePagination(req.query);
        const search = optionalString(req.query.search, 'search');
        const isActive =
          req.query.isActive === 'true' ? true : req.query.isActive === 'false' ? false : undefined;
        const { items, total } = await customersService.listCustomers(pagination, {
          ...(search ? { search } : {}),
          ...(isActive !== undefined ? { isActive } : {}),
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
    '/:id',
    requirePermission(PERMISSIONS.ORDERS_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const customer = await customersService.getCustomerById(requireParamId(req.params.id));
        sendSuccess(res, customer, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/',
    requirePermission(PERMISSIONS.ORDERS_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const contactName = optionalString(body.contactName, 'contactName');
        const phone = optionalString(body.phone, 'phone');
        const email = optionalString(body.email, 'email');
        const address = optionalString(body.address, 'address');
        const customer = await customersService.createCustomer(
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
        sendSuccess(res, customer, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id',
    requirePermission(PERMISSIONS.ORDERS_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const name = optionalString(body.name, 'name');
        const contactName = optionalString(body.contactName, 'contactName');
        const phone = optionalString(body.phone, 'phone');
        const email = optionalString(body.email, 'email');
        const address = optionalString(body.address, 'address');
        const isActive = optionalBoolean(body.isActive, 'isActive');
        const updated = await customersService.updateCustomer(
          requireParamId(req.params.id),
          {
            ...(name ? { name } : {}),
            ...(contactName ? { contactName } : {}),
            ...(phone ? { phone } : {}),
            ...(email ? { email } : {}),
            ...(address ? { address } : {}),
            ...(isActive !== undefined ? { isActive } : {}),
          },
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

export function createProductsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    requirePermission(PERMISSIONS.ORDERS_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const pagination = parsePagination(req.query);
        const search = optionalString(req.query.search, 'search');
        const category = optionalString(req.query.category, 'category');
        const isActive =
          req.query.isActive === 'true' ? true : req.query.isActive === 'false' ? false : undefined;
        const { items, total } = await productsService.listProducts(pagination, {
          ...(search ? { search } : {}),
          ...(category ? { category } : {}),
          ...(isActive !== undefined ? { isActive } : {}),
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
    '/:id',
    requirePermission(PERMISSIONS.ORDERS_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const product = await productsService.getProductById(requireParamId(req.params.id));
        sendSuccess(res, product, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/',
    requirePermission(PERMISSIONS.ORDERS_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const category = optionalString(body.category, 'category');
        const product = await productsService.createProduct(
          {
            sku: requireString(body.sku, 'sku'),
            name: requireString(body.name, 'name'),
            ...(category ? { category } : {}),
            unitOfMeasure: requireString(body.unitOfMeasure, 'unitOfMeasure'),
            standardUnitPrice: requirePositiveDecimal(body.standardUnitPrice, 'standardUnitPrice'),
          },
          req.authUser?.id ?? '',
        );
        sendSuccess(res, product, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id',
    requirePermission(PERMISSIONS.ORDERS_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const name = optionalString(body.name, 'name');
        const category = optionalString(body.category, 'category');
        const unitOfMeasure = optionalString(body.unitOfMeasure, 'unitOfMeasure');
        const isActive = optionalBoolean(body.isActive, 'isActive');
        const updated = await productsService.updateProduct(
          requireParamId(req.params.id),
          {
            ...(name ? { name } : {}),
            ...(category ? { category } : {}),
            ...(unitOfMeasure ? { unitOfMeasure } : {}),
            ...(body.standardUnitPrice !== undefined
              ? {
                  standardUnitPrice: requirePositiveDecimal(
                    body.standardUnitPrice,
                    'standardUnitPrice',
                  ),
                }
              : {}),
            ...(isActive !== undefined ? { isActive } : {}),
          },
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

export function createSalesOrdersRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    requirePermission(PERMISSIONS.ORDERS_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const pagination = parsePagination(req.query);
        const status =
          req.query.status !== undefined
            ? requireEnum(req.query.status, SALES_ORDER_STATUSES, 'status')
            : undefined;
        const customerId = optionalString(req.query.customerId, 'customerId');
        const { items, total } = await salesOrdersService.listSalesOrders(pagination, {
          ...(status ? { status } : {}),
          ...(customerId ? { customerId } : {}),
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
    '/:id',
    requirePermission(PERMISSIONS.ORDERS_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const order = await salesOrdersService.getSalesOrderById(requireParamId(req.params.id));
        sendSuccess(res, order, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/',
    requirePermission(PERMISSIONS.ORDERS_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const rawItems = Array.isArray(body.items) ? body.items : [];
        const items = rawItems.map((raw, idx) => {
          const item = asRecord(raw);
          return {
            productId: requireString(item.productId, `items[${String(idx)}].productId`),
            quantity: requirePositiveDecimal(item.quantity, `items[${String(idx)}].quantity`),
            ...(item.unitPrice !== undefined
              ? {
                  unitPrice: requirePositiveDecimal(
                    item.unitPrice,
                    `items[${String(idx)}].unitPrice`,
                  ),
                }
              : {}),
          };
        });
        const dueDate = optionalDate(body.dueDate, 'dueDate');
        const notes = optionalString(body.notes, 'notes');
        const order = await salesOrdersService.createSalesOrder(
          {
            orderNumber: requireString(body.orderNumber, 'orderNumber'),
            customerId: requireString(body.customerId, 'customerId'),
            ...(dueDate ? { dueDate } : {}),
            ...(notes ? { notes } : {}),
            items,
          },
          req.authUser?.id ?? '',
        );
        sendSuccess(res, order, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id/status',
    requirePermission(PERMISSIONS.ORDERS_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const nextStatus = requireEnum(body.status, SALES_ORDER_STATUSES, 'status');
        const updated = await salesOrdersService.transitionSalesOrderStatus(
          requireParamId(req.params.id),
          nextStatus,
          req.authUser?.id ?? '',
        );
        sendSuccess(res, updated, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id',
    requirePermission(PERMISSIONS.ORDERS_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const dueDate = optionalDate(body.dueDate, 'dueDate');
        const notes = optionalString(body.notes, 'notes');
        const updated = await salesOrdersService.updateSalesOrder(
          requireParamId(req.params.id),
          {
            ...(dueDate !== undefined ? { dueDate } : {}),
            ...(notes !== undefined ? { notes } : {}),
          },
          req.authUser?.id ?? '',
        );
        sendSuccess(res, updated, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/dispatches',
    requirePermission(PERMISSIONS.ORDERS_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const carrier = optionalString(body.carrier, 'carrier');
        const trackingNumber = optionalString(body.trackingNumber, 'trackingNumber');
        const notes = optionalString(body.notes, 'notes');
        const dispatch = await salesOrdersService.createOrderDispatch(
          requireParamId(req.params.id),
          {
            dispatchNumber: requireString(body.dispatchNumber, 'dispatchNumber'),
            quantityDispatched: requirePositiveDecimal(
              body.quantityDispatched,
              'quantityDispatched',
            ),
            ...(carrier ? { carrier } : {}),
            ...(trackingNumber ? { trackingNumber } : {}),
            ...(notes ? { notes } : {}),
          },
          req.authUser?.id ?? '',
        );
        sendSuccess(res, dispatch, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id/dispatches/:dispatchId/deliver',
    requirePermission(PERMISSIONS.ORDERS_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const updated = await salesOrdersService.markDispatchDelivered(
          requireParamId(req.params.id),
          requireParamId(req.params.dispatchId),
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
