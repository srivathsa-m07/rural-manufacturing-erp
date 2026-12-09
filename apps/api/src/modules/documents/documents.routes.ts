import { randomUUID } from 'node:crypto';
import { Router, type NextFunction, type Response } from 'express';
import { recordAuditLog } from '../../lib/audit.js';
import { BadRequestError, NotFoundError, sendSuccess } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { asRecord, requireString } from '../../lib/validation.js';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.js';
import { readDocumentBytes, saveDocumentBytes } from './storage.js';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'text/csv',
  'text/plain',
]);
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

export function createDocumentsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const entityType = requireString(req.query.entityType, 'entityType');
      const entityId = requireString(req.query.entityId, 'entityId');
      const docs = await prisma.documentAttachment.findMany({
        where: { entityType, entityId, isArchived: false },
        orderBy: { createdAt: 'desc' },
      });
      sendSuccess(res, docs, 200);
    } catch (err: unknown) {
      next(err);
    }
  });

  router.post('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const body = asRecord(req.body);
      const entityType = requireString(body.entityType, 'entityType');
      const entityId = requireString(body.entityId, 'entityId');
      const fileName = requireString(body.fileName, 'fileName');
      const mimeType = requireString(body.mimeType, 'mimeType');
      const sizeBytes = Number(body.sizeBytes);

      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        throw new BadRequestError(`Unsupported file type: ${mimeType}`);
      }
      if (!Number.isInteger(sizeBytes) || sizeBytes <= 0 || sizeBytes > MAX_FILE_SIZE_BYTES) {
        throw new BadRequestError(
          `File size must be between 1 byte and ${String(MAX_FILE_SIZE_BYTES)} bytes.`,
        );
      }

      const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storageKey = `${entityType.toLowerCase()}/${entityId}/${randomUUID()}-${safeName}`;

      if (typeof body.contentBase64 === 'string' && body.contentBase64.length > 0) {
        const buffer = Buffer.from(body.contentBase64, 'base64');
        if (buffer.byteLength > MAX_FILE_SIZE_BYTES) {
          throw new BadRequestError('Decoded file exceeds maximum size.');
        }
        await saveDocumentBytes(storageKey, buffer);
      }

      const doc = await prisma.$transaction(async (tx) => {
        const created = await tx.documentAttachment.create({
          data: {
            entityType,
            entityId,
            fileName: safeName,
            mimeType,
            sizeBytes,
            storageKey,
            uploadedById: req.authUser?.id ?? '',
          },
        });
        await recordAuditLog(tx, {
          actorId: req.authUser?.id ?? '',
          entityType: 'DocumentAttachment',
          entityId: created.id,
          action: 'CREATE',
          changes: { entityType, entityId, fileName: safeName },
        });
        return created;
      });

      sendSuccess(res, doc, 201);
    } catch (err: unknown) {
      next(err);
    }
  });

  router.patch(
    '/:id/archive',
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = requireString(req.params.id, 'id');
        const updated = await prisma.$transaction(async (tx) => {
          const existing = await tx.documentAttachment.findUnique({ where: { id } });
          if (!existing) {
            throw new NotFoundError('Document attachment not found.');
          }
          const archived = await tx.documentAttachment.update({
            where: { id },
            data: { isArchived: true },
          });
          await recordAuditLog(tx, {
            actorId: req.authUser?.id ?? '',
            entityType: 'DocumentAttachment',
            entityId: id,
            action: 'UPDATE',
            changes: { isArchived: true },
          });
          return archived;
        });
        sendSuccess(res, updated, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/:id/download',
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = requireString(req.params.id, 'id');
        const doc = await prisma.documentAttachment.findUnique({ where: { id } });
        if (!doc || doc.isArchived) {
          throw new NotFoundError('Document attachment not found.');
        }
        const bytes = await readDocumentBytes(doc.storageKey);
        res.setHeader('Content-Type', doc.mimeType);
        res.setHeader('Content-Disposition', `attachment; filename="${doc.fileName}"`);
        res.send(bytes);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  return router;
}
