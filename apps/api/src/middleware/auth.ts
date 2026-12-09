import type { AuthUserProfile } from '@kottravai/shared';
import type { NextFunction, Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../lib/http.js';
import { hasPermission, type Permission } from '../modules/auth/permissions.js';
import { verifyAccessToken } from '../modules/auth/token.js';

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUserProfile;
}

export function requireAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    next(new UnauthorizedError('Missing or invalid authorization header.'));
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next(new UnauthorizedError('Missing access token.'));
    return;
  }

  try {
    const payload = verifyAccessToken(token);
    req.authUser = {
      id: payload.sub,
      email: payload.email,
      fullName: '',
      roleCode: payload.roleCode,
      permissions: payload.permissions,
      clusterId: payload.clusterId,
    };
    next();
  } catch (err: unknown) {
    next(err);
  }
}

export function requirePermission(permission: Permission) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      next(new UnauthorizedError('Authentication required.'));
      return;
    }

    if (!hasPermission(req.authUser.permissions, permission)) {
      next(new ForbiddenError('Insufficient permissions for this operation.'));
      return;
    }

    next();
  };
}
