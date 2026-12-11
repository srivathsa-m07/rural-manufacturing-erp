import { API_ROUTES } from '@kottravai/shared';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { env, parseCorsOrigins } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import type { RateLimitOptions } from './middleware/rate-limit.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import type { AiService } from './modules/ai/ai.service.js';
import { createAiRouter } from './modules/ai/ai.routes.js';
import { createArtisansRouter } from './modules/artisans/artisans.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import type { AuthService } from './modules/auth/auth.service.js';
import { createBomRouter } from './modules/bom/bom.routes.js';
import { createDashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { createFinanceRouter } from './modules/finance/finance.routes.js';
import { createHealthRouter, createReadyRouter } from './modules/health/health.routes.js';
import type { DatabasePing } from './modules/health/health.service.js';
import { createInventoryRouter } from './modules/inventory/inventory.routes.js';
import { createDocumentsRouter } from './modules/documents/documents.routes.js';
import { createNotificationsRouter } from './modules/notifications/notifications.routes.js';
import {
  createCustomersRouter,
  createProductsRouter,
  createSalesOrdersRouter,
} from './modules/orders/orders.routes.js';
import { createOrgRouter } from './modules/org/org.routes.js';
import {
  createPurchaseOrdersRouter,
  createSuppliersRouter,
} from './modules/procurement/procurement.routes.js';
import { createProductionRouter } from './modules/production/production.routes.js';
import { createQualityRouter } from './modules/quality/quality.routes.js';
import { createReportsRouter } from './modules/reports/reports.routes.js';
import { createSearchRouter } from './modules/search/search.routes.js';

export interface CreateAppOptions {
  pingDatabase?: DatabasePing;
  authService?: AuthService;
  authRateLimit?: RateLimitOptions;
  aiService?: AiService;
}

export function createApp(options: CreateAppOptions = {}): express.Express {
  const app = express();

  app.disable('x-powered-by');
  if (env.nodeEnv === 'production') {
    app.set('trust proxy', 1);
  }
  app.use(requestIdMiddleware);
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  const allowedOrigins = parseCorsOrigins(env.corsOrigin);
  app.use(cors({ origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins }));
  app.use(express.json({ limit: '100kb' }));

  const healthRouter = createHealthRouter();
  const readyRouter = createReadyRouter(options.pingDatabase);
  const authRouter = createAuthRouter({
    ...(options.authService ? { authService: options.authService } : {}),
    ...(options.authRateLimit ? { rateLimit: options.authRateLimit } : {}),
  });

  app.use('/health', healthRouter);
  app.use(API_ROUTES.health, healthRouter);
  app.use(API_ROUTES.ready, readyRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/customers', createCustomersRouter());
  app.use('/api/v1/products', createProductsRouter());
  app.use('/api/v1/sales-orders', createSalesOrdersRouter());
  app.use('/api/v1/suppliers', createSuppliersRouter());
  app.use('/api/v1/purchase-orders', createPurchaseOrdersRouter());
  app.use('/api/v1/inventory', createInventoryRouter());
  app.use('/api/v1/production', createProductionRouter());
  app.use('/api/v1/quality', createQualityRouter());
  app.use('/api/v1/artisans', createArtisansRouter());
  app.use('/api/v1/dashboard', createDashboardRouter());
  app.use('/api/v1/ai', createAiRouter(options.aiService));
  app.use('/api/v1/org', createOrgRouter());
  app.use('/api/v1/bom', createBomRouter());
  app.use('/api/v1/search', createSearchRouter());
  app.use('/api/v1/reports', createReportsRouter());
  app.use('/api/v1/documents', createDocumentsRouter());
  app.use('/api/v1/notifications', createNotificationsRouter());
  app.use('/api/v1/finance', createFinanceRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
