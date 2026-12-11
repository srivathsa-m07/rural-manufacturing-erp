import { Router, type NextFunction, type Response } from 'express';
import { sendSuccess } from '../../lib/http.js';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.js';
import * as dashboardService from './dashboard.service.js';

export function createDashboardRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/summary', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const principal = req.authUser ?? { clusterId: null, permissions: [] };
      const summary = await dashboardService.getOperationalSummary(principal);
      sendSuccess(res, summary, 200);
    } catch (err: unknown) {
      next(err);
    }
  });

  router.get('/analytics', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const principal = req.authUser ?? { clusterId: null, permissions: [] };
      const analytics = await dashboardService.getExecutiveAnalytics(principal);
      sendSuccess(res, analytics, 200);
    } catch (err: unknown) {
      next(err);
    }
  });

  return router;
}
