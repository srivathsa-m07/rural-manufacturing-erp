import type { HealthCheckResponse, ReadinessCheckResponse } from '@kottravai/shared';
import { env } from '../../config/env.js';
import { checkDatabaseConnection } from '../../lib/prisma.js';

export type DatabasePing = () => Promise<boolean>;

export function getLivenessStatus(): HealthCheckResponse {
  return {
    status: 'ok',
    service: '@kottravai/api',
    environment: env.nodeEnv,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
  };
}

export async function getReadinessStatus(
  pingDatabase: DatabasePing = checkDatabaseConnection,
): Promise<ReadinessCheckResponse> {
  const isConnected = await pingDatabase();
  return {
    status: isConnected ? 'ready' : 'not_ready',
    service: '@kottravai/api',
    database: isConnected ? 'connected' : 'unavailable',
    timestamp: new Date().toISOString(),
  };
}
