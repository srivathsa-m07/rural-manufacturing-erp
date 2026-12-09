import type { ApiSuccessResponse, PaginationMeta } from '@kottravai/shared';
import type { Response } from 'express';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, code = 'BAD_REQUEST') {
    super(400, code, message);
    this.name = 'BadRequestError';
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found.', code = 'NOT_FOUND') {
    super(404, code, message);
    this.name = 'NotFoundError';
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required.', code = 'UNAUTHORIZED') {
    super(401, code, message);
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Insufficient permissions.', code = 'FORBIDDEN') {
    super(403, code, message);
    this.name = 'ForbiddenError';
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict.', code = 'CONFLICT') {
    super(409, code, message);
    this.name = 'ConflictError';
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = 'Service temporarily unavailable.', code = 'SERVICE_UNAVAILABLE') {
    super(503, code, message);
    this.name = 'ServiceUnavailableError';
  }
}

export function sendSuccess(
  res: Response,
  data: unknown,
  statusCode = 200,
  meta?: PaginationMeta,
): void {
  const payload: ApiSuccessResponse<unknown> = meta ? { data, meta } : { data };
  res.status(statusCode).json(payload);
}

export interface PaginationParams {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
}

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

function parsePositiveInt(raw: unknown, fieldName: string): number {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
    throw new BadRequestError(`Query parameter "${fieldName}" must be a positive integer.`);
  }
  const value = Number.parseInt(raw, 10);
  if (value < 1) {
    throw new BadRequestError(`Query parameter "${fieldName}" must be at least 1.`);
  }
  return value;
}

export function parsePagination(query: Record<string, unknown>): PaginationParams {
  const page = query.page === undefined ? DEFAULT_PAGE : parsePositiveInt(query.page, 'page');
  const pageSize =
    query.pageSize === undefined ? DEFAULT_PAGE_SIZE : parsePositiveInt(query.pageSize, 'pageSize');

  if (pageSize > MAX_PAGE_SIZE) {
    throw new BadRequestError(`Query parameter "pageSize" cannot exceed ${String(MAX_PAGE_SIZE)}.`);
  }

  return {
    page,
    pageSize,
    skip: (page - 1) * pageSize,
    take: pageSize,
  };
}
