export type HealthStatus = 'ok' | 'degraded';

/**
 * Shared response contract for the backend liveness endpoint.
 */
export interface HealthCheckResponse {
  status: HealthStatus;
  service: string;
  environment: string;
  timestamp: string;
  uptimeSeconds: number;
}

export type ReadinessStatus = 'ready' | 'not_ready';

/**
 * Shared response contract for the backend database readiness endpoint.
 */
export interface ReadinessCheckResponse {
  status: ReadinessStatus;
  service: string;
  database: 'connected' | 'unavailable';
  timestamp: string;
}
