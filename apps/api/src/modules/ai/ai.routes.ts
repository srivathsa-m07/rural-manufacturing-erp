import { Router, type NextFunction, type Response } from 'express';
import { sendSuccess } from '../../lib/http.js';
import { asRecord } from '../../lib/validation.js';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { AiService } from './ai.service.js';

export function createAiRouter(service: AiService = new AiService()): Router {
  const router = Router();
  const aiRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 20 });

  router.use(requireAuth);

  router.post(
    '/query',
    aiRateLimiter,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = asRecord(req.body);
        const principal = req.authUser ?? { clusterId: null, permissions: [] };
        const result = await service.query(body.question, principal);
        sendSuccess(res, result, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  return router;
}
