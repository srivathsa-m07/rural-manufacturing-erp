import { Router } from 'express';
import { createReadinessHandler, handleLiveness } from './health.controller.js';
import type { DatabasePing } from './health.service.js';

export function createHealthRouter(): Router {
  const router = Router();
  router.get('/', handleLiveness);
  return router;
}

export function createReadyRouter(pingDatabase?: DatabasePing): Router {
  const router = Router();
  router.get('/', createReadinessHandler(pingDatabase));
  return router;
}
