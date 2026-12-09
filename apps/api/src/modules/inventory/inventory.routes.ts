import type { InventoryItemType, InventoryMovementType } from '@prisma/client';
import { Router, type NextFunction, type Response } from 'express';
import { parsePagination, sendSuccess } from '../../lib/http.js';
import {
  asRecord,
  optionalString,
  requireEnum,
  requireNonNegativeDecimal,
  requirePositiveDecimal,
  requireSignedNonZeroDecimal,
  requireString,
} from '../../lib/validation.js';
import {
  requireAuth,
  requirePermission,
  type AuthenticatedRequest,
} from '../../middleware/auth.js';
import { PERMISSIONS } from '../auth/permissions.js';
import * as inventoryService from './inventory.service.js';

const ITEM_TYPES: readonly InventoryItemType[] = ['RAW_MATERIAL', 'FINISHED_PRODUCT'];
const MOVEMENT_TYPES: readonly InventoryMovementType[] = ['RECEIPT', 'ISSUE', 'ADJUSTMENT'];

export function createInventoryRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/stock',
    requirePermission(PERMISSIONS.INVENTORY_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const itemType =
          req.query.itemType !== undefined
            ? requireEnum(req.query.itemType, ITEM_TYPES, 'itemType')
            : undefined;
        const locationId = optionalString(req.query.locationId, 'locationId');
        const stock = await inventoryService.getStockSummary({
          ...(itemType ? { itemType } : {}),
          ...(locationId ? { locationId } : {}),
        });
        sendSuccess(res, stock, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/movements',
    requirePermission(PERMISSIONS.INVENTORY_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const pagination = parsePagination(req.query);
        const itemType =
          req.query.itemType !== undefined
            ? requireEnum(req.query.itemType, ITEM_TYPES, 'itemType')
            : undefined;
        const locationId = optionalString(req.query.locationId, 'locationId');
        const rawMaterialId = optionalString(req.query.rawMaterialId, 'rawMaterialId');
        const productId = optionalString(req.query.productId, 'productId');
        const { items, total } = await inventoryService.listInventoryMovements(pagination, {
          ...(itemType ? { itemType } : {}),
          ...(locationId ? { locationId } : {}),
          ...(rawMaterialId ? { rawMaterialId } : {}),
          ...(productId ? { productId } : {}),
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
    '/movements',
    requirePermission(PERMISSIONS.INVENTORY_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const rawMaterialId = optionalString(body.rawMaterialId, 'rawMaterialId');
        const productId = optionalString(body.productId, 'productId');
        const referenceType = optionalString(body.referenceType, 'referenceType');
        const referenceId = optionalString(body.referenceId, 'referenceId');
        const notes = optionalString(body.notes, 'notes');

        const movement = await inventoryService.recordInventoryMovement(
          {
            movementType: requireEnum(body.movementType, MOVEMENT_TYPES, 'movementType'),
            itemType: requireEnum(body.itemType, ITEM_TYPES, 'itemType'),
            ...(rawMaterialId ? { rawMaterialId } : {}),
            ...(productId ? { productId } : {}),
            locationId: requireString(body.locationId, 'locationId'),
            quantityDelta: requireSignedNonZeroDecimal(body.quantityDelta, 'quantityDelta'),
            ...(referenceType ? { referenceType } : {}),
            ...(referenceId ? { referenceId } : {}),
            ...(notes ? { notes } : {}),
          },
          req.authUser?.id ?? '',
        );
        sendSuccess(res, movement, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/raw-materials',
    requirePermission(PERMISSIONS.INVENTORY_READ),
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const materials = await inventoryService.listRawMaterials();
        sendSuccess(res, materials, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/raw-materials',
    requirePermission(PERMISSIONS.INVENTORY_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const material = await inventoryService.createRawMaterial(
          {
            sku: requireString(body.sku, 'sku'),
            name: requireString(body.name, 'name'),
            unitOfMeasure: requireString(body.unitOfMeasure, 'unitOfMeasure'),
            standardUnitCost: requirePositiveDecimal(body.standardUnitCost, 'standardUnitCost'),
            ...(body.reorderThreshold !== undefined
              ? {
                  reorderThreshold: requireNonNegativeDecimal(
                    body.reorderThreshold,
                    'reorderThreshold',
                  ),
                }
              : {}),
          },
          req.authUser?.id ?? '',
        );
        sendSuccess(res, material, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/transfer',
    requirePermission(PERMISSIONS.INVENTORY_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const rawMaterialId = optionalString(body.rawMaterialId, 'rawMaterialId');
        const productId = optionalString(body.productId, 'productId');
        const notes = optionalString(body.notes, 'notes');
        const result = await inventoryService.transferStock(
          {
            itemType: requireEnum(body.itemType, ITEM_TYPES, 'itemType'),
            ...(rawMaterialId ? { rawMaterialId } : {}),
            ...(productId ? { productId } : {}),
            fromLocationId: requireString(body.fromLocationId, 'fromLocationId'),
            toLocationId: requireString(body.toLocationId, 'toLocationId'),
            quantity: requirePositiveDecimal(body.quantity, 'quantity'),
            ...(notes ? { notes } : {}),
          },
          req.authUser?.id ?? '',
        );
        sendSuccess(res, result, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/reorder-alerts',
    requirePermission(PERMISSIONS.INVENTORY_READ),
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const stock = await inventoryService.getStockSummary({});
        const materials = await inventoryService.listRawMaterials();
        const onHandByMaterial = new Map<string, number>();
        for (const row of stock) {
          if (row.rawMaterialId) {
            onHandByMaterial.set(
              row.rawMaterialId,
              (onHandByMaterial.get(row.rawMaterialId) ?? 0) + Number(row.onHandQuantity),
            );
          }
        }
        const alerts = materials
          .map((m) => {
            const onHand = onHandByMaterial.get(m.id) ?? 0;
            const threshold = Number(m.reorderThreshold ?? 0);
            return {
              rawMaterialId: m.id,
              sku: m.sku,
              name: m.name,
              unitOfMeasure: m.unitOfMeasure,
              onHand,
              reorderThreshold: threshold,
              shortfall: Math.max(0, threshold - onHand),
            };
          })
          .filter((a) => a.reorderThreshold > 0 && a.onHand <= a.reorderThreshold);
        sendSuccess(res, alerts, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  return router;
}
