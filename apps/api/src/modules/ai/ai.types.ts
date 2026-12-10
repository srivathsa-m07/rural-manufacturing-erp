import type { AiSourceReference } from '@kottravai/shared';
import type { ClusterScopedPrincipal } from '../auth/permissions.js';

export interface AiPrincipal extends ClusterScopedPrincipal {
  userId?: string;
  email?: string;
  roleCode?: string;
}

export interface ErpContextResult {
  verifiedData: string[];
  calculatedMetrics: string[];
  missingInformation: string[];
  sources?: AiSourceReference[];
  retrievedAt?: string;
}

export type AiDataLoader = (intent: string, principal: AiPrincipal) => Promise<ErpContextResult>;

export interface AiServiceConfig {
  providerName: string;
  model: string | null;
  timeoutMs: number;
  auditEnabled?: boolean;
}
