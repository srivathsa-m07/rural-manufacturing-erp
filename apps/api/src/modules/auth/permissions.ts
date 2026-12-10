import { ForbiddenError } from '../../lib/http.js';

/**
 * Granular permissions for the Rural Manufacturing ERP.
 * Role-to-permission mappings are provisional and configurable pending Kottravai validation.
 */
export const PERMISSIONS = {
  CLUSTER_READ_ALL: 'cluster:read_all',
  ORDERS_READ: 'orders:read',
  ORDERS_WRITE: 'orders:write',
  INVENTORY_READ: 'inventory:read',
  INVENTORY_WRITE: 'inventory:write',
  PROCUREMENT_READ: 'procurement:read',
  PROCUREMENT_WRITE: 'procurement:write',
  PRODUCTION_READ: 'production:read',
  PRODUCTION_WRITE: 'production:write',
  QUALITY_READ: 'quality:read',
  QUALITY_WRITE: 'quality:write',
  ARTISANS_READ: 'artisans:read',
  ARTISANS_WRITE: 'artisans:write',
  PAYMENTS_READ: 'payments:read',
  PAYMENTS_WRITE: 'payments:write',
  USERS_MANAGE: 'users:manage',
  AUDIT_READ: 'audit:read',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

const ALL_PERMISSIONS: readonly Permission[] = Object.values(PERMISSIONS);

/**
 * Proposed application role codes mapped to permissions.
 * Unknown roles receive zero permissions (deny-by-default).
 */
export const ROLE_PERMISSIONS: Readonly<Record<string, readonly Permission[]>> = {
  MANAGEMENT: ALL_PERMISSIONS,
  ORDER_MANAGER: [PERMISSIONS.ORDERS_READ, PERMISSIONS.ORDERS_WRITE],
  INVENTORY_PROCUREMENT: [
    PERMISSIONS.INVENTORY_READ,
    PERMISSIONS.INVENTORY_WRITE,
    PERMISSIONS.PROCUREMENT_READ,
    PERMISSIONS.PROCUREMENT_WRITE,
  ],
  PRODUCTION_COORDINATOR: [
    PERMISSIONS.PRODUCTION_READ,
    PERMISSIONS.PRODUCTION_WRITE,
    PERMISSIONS.INVENTORY_READ,
  ],
  QUALITY_INSPECTOR: [
    PERMISSIONS.QUALITY_READ,
    PERMISSIONS.QUALITY_WRITE,
    PERMISSIONS.PRODUCTION_READ,
  ],
  ARTISAN_MANAGER: [
    PERMISSIONS.ARTISANS_READ,
    PERMISSIONS.ARTISANS_WRITE,
    PERMISSIONS.PRODUCTION_READ,
  ],
  ACCOUNTS_PAYMENT: [
    PERMISSIONS.PAYMENTS_READ,
    PERMISSIONS.PAYMENTS_WRITE,
    PERMISSIONS.ARTISANS_READ,
  ],
};

export function getPermissionsForRole(roleCode: string): readonly Permission[] {
  return ROLE_PERMISSIONS[roleCode] ?? [];
}

export function hasPermission(userPermissions: readonly string[], required: Permission): boolean {
  return userPermissions.includes(required);
}

export interface ClusterScopedPrincipal {
  userId?: string;
  clusterId: string | null;
  permissions: readonly string[];
}

export type ResolvedClusterScope =
  { mode: 'ALL' } | { mode: 'CLUSTER'; clusterId: string } | { mode: 'DENIED' };

/**
 * Resolves a fail-closed cluster access scope.
 * Only principals with `cluster:read_all` receive multi-cluster visibility.
 * Principals without `cluster:read_all` and without an assigned `clusterId` fail closed (`DENIED`).
 */
export function resolveClusterScope(principal: ClusterScopedPrincipal): ResolvedClusterScope {
  if (principal.permissions.includes(PERMISSIONS.CLUSTER_READ_ALL)) {
    return { mode: 'ALL' };
  }
  if (principal.clusterId && principal.clusterId.trim().length > 0) {
    return { mode: 'CLUSTER', clusterId: principal.clusterId };
  }
  return { mode: 'DENIED' };
}

/**
 * Enforces cluster-level data isolation unless the principal holds `cluster:read_all`.
 */
export function assertClusterAccess(
  principal: ClusterScopedPrincipal,
  targetClusterId: string,
): void {
  const scope = resolveClusterScope(principal);
  if (scope.mode === 'ALL') {
    return;
  }

  if (scope.mode === 'DENIED' || scope.clusterId !== targetClusterId) {
    throw new ForbiddenError('Access denied for the requested artisan cluster.');
  }
}
