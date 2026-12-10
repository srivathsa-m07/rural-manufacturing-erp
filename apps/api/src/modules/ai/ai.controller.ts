import type { NextFunction, Response } from 'express';
import { sendSuccess } from '../../lib/http.js';
import { asRecord, requireParamId } from '../../lib/validation.js';
import type { AuthenticatedRequest } from '../../middleware/auth.js';
import type { AiService } from './ai.service.js';
import { resolveAiPrincipal } from './safety/permission-guard.js';

export function createAiController(service: AiService) {
  return {
    status(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
      try {
        const principal = resolveAiPrincipal(req);
        const result = service.getStatus(principal);
        sendSuccess(res, result, 200);
      } catch (err: unknown) {
        next(err);
      }
    },

    async query(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const body = asRecord(req.body);
        const principal = resolveAiPrincipal(req);
        const result = await service.query(body.question, principal);
        sendSuccess(res, result, 200);
      } catch (err: unknown) {
        next(err);
      }
    },

    async chat(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const principal = resolveAiPrincipal(req);
        const result = await service.chat(req.body, principal);
        sendSuccess(res, result, 200);
      } catch (err: unknown) {
        next(err);
      }
    },

    async listConversations(
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction,
    ): Promise<void> {
      try {
        const principal = resolveAiPrincipal(req);
        const items = await service.listConversations(principal);
        sendSuccess(res, items, 200);
      } catch (err: unknown) {
        next(err);
      }
    },

    async getConversation(
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction,
    ): Promise<void> {
      try {
        const principal = resolveAiPrincipal(req);
        const id = requireParamId(req.params.id);
        const conversation = await service.getConversation(id, principal);
        sendSuccess(res, conversation, 200);
      } catch (err: unknown) {
        next(err);
      }
    },

    async deleteConversation(
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction,
    ): Promise<void> {
      try {
        const principal = resolveAiPrincipal(req);
        const id = requireParamId(req.params.id);
        const result = await service.deleteConversation(id, principal);
        sendSuccess(res, result, 200);
      } catch (err: unknown) {
        next(err);
      }
    },

    async feedback(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const principal = resolveAiPrincipal(req);
        const result = await service.recordFeedback(req.body, principal);
        sendSuccess(res, result, 201);
      } catch (err: unknown) {
        next(err);
      }
    },
  };
}
