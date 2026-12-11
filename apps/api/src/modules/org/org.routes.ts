import { Router, type NextFunction, type Response } from 'express';
import { recordAuditLog } from '../../lib/audit.js';
import { BadRequestError, parsePagination, sendSuccess } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { asRecord, optionalString, requireString } from '../../lib/validation.js';
import {
  requireAuth,
  requirePermission,
  type AuthenticatedRequest,
} from '../../middleware/auth.js';
import { hashPassword } from '../auth/password.js';
import { PERMISSIONS } from '../auth/permissions.js';

export function createOrgRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/clusters', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const perms = req.authUser?.permissions ?? [];
      const canReadAll = perms.includes(PERMISSIONS.CLUSTER_READ_ALL);
      const clusters = await prisma.artisanCluster.findMany({
        where: canReadAll ? {} : { id: req.authUser?.clusterId ?? '__none__' },
        orderBy: { name: 'asc' },
      });
      sendSuccess(res, clusters, 200);
    } catch (err: unknown) {
      next(err);
    }
  });

  router.post(
    '/clusters',
    requirePermission(PERMISSIONS.USERS_MANAGE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const region = optionalString(body.region, 'region');
        const cluster = await prisma.$transaction(async (tx) => {
          const created = await tx.artisanCluster.create({
            data: {
              code: requireString(body.code, 'code'),
              name: requireString(body.name, 'name'),
              region: region ?? null,
            },
          });
          await recordAuditLog(tx, {
            actorId: req.authUser?.id ?? null,
            entityType: 'ArtisanCluster',
            entityId: created.id,
            action: 'CREATE',
            changes: { code: created.code, name: created.name },
          });
          return created;
        });
        sendSuccess(res, cluster, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/locations',
    requirePermission(PERMISSIONS.INVENTORY_READ),
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const locations = await prisma.inventoryLocation.findMany({
          include: { cluster: true },
          orderBy: { name: 'asc' },
        });
        sendSuccess(res, locations, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/locations',
    requirePermission(PERMISSIONS.INVENTORY_WRITE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const clusterId = optionalString(body.clusterId, 'clusterId');
        const location = await prisma.$transaction(async (tx) => {
          const created = await tx.inventoryLocation.create({
            data: {
              code: requireString(body.code, 'code'),
              name: requireString(body.name, 'name'),
              clusterId: clusterId ?? null,
            },
          });
          await recordAuditLog(tx, {
            actorId: req.authUser?.id ?? null,
            entityType: 'InventoryLocation',
            entityId: created.id,
            action: 'CREATE',
            changes: { code: created.code, name: created.name },
          });
          return created;
        });
        sendSuccess(res, location, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/roles',
    requirePermission(PERMISSIONS.USERS_MANAGE),
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const roles = await prisma.role.findMany({ orderBy: { code: 'asc' } });
        sendSuccess(res, roles, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/users',
    requirePermission(PERMISSIONS.USERS_MANAGE),
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const users = await prisma.user.findMany({
          select: {
            id: true,
            email: true,
            fullName: true,
            isActive: true,
            roleId: true,
            clusterId: true,
            createdAt: true,
            role: { select: { code: true, name: true } },
            cluster: { select: { code: true, name: true } },
          },
          orderBy: { createdAt: 'desc' },
        });
        sendSuccess(res, users, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/users',
    requirePermission(PERMISSIONS.USERS_MANAGE),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const email = requireString(body.email, 'email').toLowerCase();
        const fullName = requireString(body.fullName, 'fullName');
        const password = requireString(body.password, 'password');
        if (password.length < 8) {
          throw new BadRequestError('Password must be at least 8 characters.');
        }
        const roleId = requireString(body.roleId, 'roleId');
        const clusterId = optionalString(body.clusterId, 'clusterId');
        const passwordHash = await hashPassword(password);

        const created = await prisma.$transaction(async (tx) => {
          const user = await tx.user.create({
            data: {
              email,
              fullName,
              passwordHash,
              roleId,
              clusterId: clusterId ?? null,
            },
            select: {
              id: true,
              email: true,
              fullName: true,
              isActive: true,
              roleId: true,
              clusterId: true,
              createdAt: true,
            },
          });
          await recordAuditLog(tx, {
            actorId: req.authUser?.id ?? null,
            entityType: 'User',
            entityId: user.id,
            action: 'CREATE',
            changes: { email: user.email, roleId: user.roleId },
          });
          return user;
        });
        sendSuccess(res, created, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/audit-logs',
    requirePermission(PERMISSIONS.AUDIT_READ),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const pagination = parsePagination(req.query);
        const [items, total] = await Promise.all([
          prisma.auditLog.findMany({
            include: { actor: { select: { id: true, fullName: true, email: true } } },
            skip: pagination.skip,
            take: pagination.take,
            orderBy: { occurredAt: 'desc' },
          }),
          prisma.auditLog.count(),
        ]);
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

  return router;
}
