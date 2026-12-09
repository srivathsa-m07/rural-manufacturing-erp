import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { createRateLimiter, type RateLimitOptions } from '../../middleware/rate-limit.js';
import { createAuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';

export interface AuthRouterOptions {
  authService?: AuthService;
  rateLimit?: RateLimitOptions;
}

export function createAuthRouter(options: AuthRouterOptions = {}): Router {
  const router = Router();
  const service = options.authService ?? new AuthService();
  const controller = createAuthController(service);
  const authRateLimiter = createRateLimiter(
    options.rateLimit ?? { windowMs: 60_000, maxRequests: 10 },
  );

  router.post('/login', authRateLimiter, (req, res, next) => {
    void controller.login(req, res, next);
  });
  router.post('/refresh', authRateLimiter, (req, res, next) => {
    void controller.refresh(req, res, next);
  });
  router.post('/logout', (req, res, next) => {
    void controller.logout(req, res, next);
  });
  router.get('/me', requireAuth, (req, res, next) => {
    void controller.me(req, res, next);
  });

  return router;
}
