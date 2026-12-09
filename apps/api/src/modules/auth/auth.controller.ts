import type { ApiSuccessResponse, AuthTokensResponse, AuthUserProfile } from '@kottravai/shared';
import type { NextFunction, Request, Response } from 'express';
import { sendSuccess, UnauthorizedError } from '../../lib/http.js';
import type { AuthenticatedRequest } from '../../middleware/auth.js';
import type { AuthService } from './auth.service.js';

export function createAuthController(authService: AuthService) {
  return {
    async login(
      req: Request,
      res: Response<ApiSuccessResponse<AuthTokensResponse>>,
      next: NextFunction,
    ): Promise<void> {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const result = await authService.login(body.email, body.password);
        sendSuccess(res, result, 200);
      } catch (err: unknown) {
        next(err);
      }
    },

    async refresh(
      req: Request,
      res: Response<ApiSuccessResponse<AuthTokensResponse>>,
      next: NextFunction,
    ): Promise<void> {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const result = await authService.refresh(body.refreshToken);
        sendSuccess(res, result, 200);
      } catch (err: unknown) {
        next(err);
      }
    },

    async logout(
      req: Request,
      res: Response<ApiSuccessResponse<{ loggedOut: true }>>,
      next: NextFunction,
    ): Promise<void> {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        await authService.logout(body.refreshToken);
        sendSuccess(res, { loggedOut: true }, 200);
      } catch (err: unknown) {
        next(err);
      }
    },

    async me(
      req: AuthenticatedRequest,
      res: Response<ApiSuccessResponse<AuthUserProfile>>,
      next: NextFunction,
    ): Promise<void> {
      try {
        if (!req.authUser) {
          throw new UnauthorizedError();
        }
        const profile = await authService.getMe(req.authUser.id);
        sendSuccess(res, profile, 200);
      } catch (err: unknown) {
        next(err);
      }
    },
  };
}
