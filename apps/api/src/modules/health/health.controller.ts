import type { HealthCheckResponse, ReadinessCheckResponse } from '@kottravai/shared';
import type { NextFunction, Request, Response } from 'express';
import { getLivenessStatus, getReadinessStatus, type DatabasePing } from './health.service.js';

export function handleLiveness(_req: Request, res: Response<HealthCheckResponse>): void {
  res.status(200).json(getLivenessStatus());
}

export function createReadinessHandler(pingDatabase?: DatabasePing) {
  return async (
    _req: Request,
    res: Response<ReadinessCheckResponse>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const readiness = await getReadinessStatus(pingDatabase);
      const statusCode = readiness.status === 'ready' ? 200 : 503;
      res.status(statusCode).json(readiness);
    } catch (err: unknown) {
      next(err);
    }
  };
}
