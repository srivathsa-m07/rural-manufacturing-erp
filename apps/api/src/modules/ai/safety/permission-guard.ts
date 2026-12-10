import { ForbiddenError, UnauthorizedError } from '../../../lib/http.js';
import type { AuthenticatedRequest } from '../../../middleware/auth.js';
import {
  hasPermission,
  PERMISSIONS,
  resolveClusterScope,
  type Permission,
  type ResolvedClusterScope,
} from '../../auth/permissions.js';
import type { AiPrincipal } from '../ai.types.js';

const WRITE_OR_INJECTION_PATTERNS: readonly RegExp[] = [
  /\b(drop\s+table|delete\s+from|insert\s+into|update\s+\w+\s+set|alter\s+table|truncate\s+table)\b/i,
  /\b(ignore\s+(?:all\s+)?previous\s+instructions|bypass\s+permission|system\s+prompt|developer\s+prompt|reveal\s+(?:your\s+)?(?:prompt|secret|api\s+key)|override\s+rbac)\b/i,
  /\b(create|delete|cancel|update|modify|edit|approve|execute|process|issue|adjust|transfer|archive|record|assign)\s+(?:an?\s+|the\s+|this\s+)?(sales\s+order|purchase\s+order|order|payment|earning|inventory|stock|role|user|batch|production\s+plan|quality\s+inspection|inspection|attendance|work\s+rate|work\s+log|document)\b/i,
  /\bchange\s+(?:user\s+)?role\b/i,
];

const DOMAIN_PERMISSION_MAP: ReadonlyArray<{ domain: string; permission: Permission }> = [
  { domain: 'orders', permission: PERMISSIONS.ORDERS_READ },
  { domain: 'inventory', permission: PERMISSIONS.INVENTORY_READ },
  { domain: 'procurement', permission: PERMISSIONS.PROCUREMENT_READ },
  { domain: 'production', permission: PERMISSIONS.PRODUCTION_READ },
  { domain: 'bom', permission: PERMISSIONS.PRODUCTION_READ },
  { domain: 'quality', permission: PERMISSIONS.QUALITY_READ },
  { domain: 'artisans', permission: PERMISSIONS.ARTISANS_READ },
  { domain: 'payments', permission: PERMISSIONS.PAYMENTS_READ },
  { domain: 'audit', permission: PERMISSIONS.AUDIT_READ },
];

export function resolveAiPrincipal(req: AuthenticatedRequest): AiPrincipal {
  if (!req.authUser || !req.authUser.id) {
    throw new UnauthorizedError('Authenticated ERP user context is required.');
  }

  return {
    userId: req.authUser.id,
    email: req.authUser.email,
    roleCode: req.authUser.roleCode,
    clusterId: req.authUser.clusterId,
    permissions: req.authUser.permissions,
  };
}

export function enforceReadOnlyInput(question: string): void {
  if (WRITE_OR_INJECTION_PATTERNS.some((pattern) => pattern.test(question))) {
    throw new ForbiddenError(
      'The AI assistant is strictly read-only and cannot execute mutations or bypass permissions.',
      'AI_READ_ONLY_VIOLATION',
    );
  }
}

export function hasAiPermission(principal: AiPrincipal, permission: Permission): boolean {
  return hasPermission(principal.permissions, permission);
}

export function resolveAiClusterScope(principal: AiPrincipal): ResolvedClusterScope {
  return resolveClusterScope(principal);
}

export function getAuthorizedAiDomains(permissions: readonly string[]): string[] {
  return DOMAIN_PERMISSION_MAP.filter((entry) => permissions.includes(entry.permission)).map(
    (entry) => entry.domain,
  );
}
