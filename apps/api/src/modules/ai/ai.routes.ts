import { Router } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { createAiController } from './ai.controller.js';
import { AiService } from './ai.service.js';

export function createAiRouter(service: AiService = new AiService()): Router {
  const router = Router();
  const controller = createAiController(service);
  const aiRateLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 20,
    keyGenerator: (req) => {
      const authReq = req as AuthenticatedRequest;
      return authReq.authUser?.id ?? req.ip ?? 'unknown';
    },
  });

  router.use(requireAuth);

  router.get('/status', (req, res, next) => {
    controller.status(req as AuthenticatedRequest, res, next);
  });

  router.post('/query', aiRateLimiter, (req, res, next) => {
    void controller.query(req as AuthenticatedRequest, res, next);
  });

  router.post('/chat', aiRateLimiter, (req, res, next) => {
    void controller.chat(req as AuthenticatedRequest, res, next);
  });

  router.get('/conversations', (req, res, next) => {
    void controller.listConversations(req as AuthenticatedRequest, res, next);
  });

  router.get('/conversations/:id', (req, res, next) => {
    void controller.getConversation(req as AuthenticatedRequest, res, next);
  });

  router.delete('/conversations/:id', (req, res, next) => {
    void controller.deleteConversation(req as AuthenticatedRequest, res, next);
  });

  router.post('/feedback', aiRateLimiter, (req, res, next) => {
    void controller.feedback(req as AuthenticatedRequest, res, next);
  });

  return router;
}
