import type { AuditAction, Prisma } from '@prisma/client';

export interface AuditEntryInput {
  actorId?: string | null;
  entityType: string;
  entityId: string;
  action: AuditAction;
  changes?: Prisma.InputJsonValue;
}

export async function recordAuditLog(
  tx: Prisma.TransactionClient,
  entry: AuditEntryInput,
): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorId: entry.actorId ?? null,
      entityType: entry.entityType,
      entityId: entry.entityId,
      action: entry.action,
      ...(entry.changes !== undefined ? { changes: entry.changes } : {}),
    },
  });
}
