import { Prisma } from '@prisma/client';
import { BadRequestError } from './http.js';

export function asRecord(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new BadRequestError('Request body must be a JSON object.');
  }
  return body as Record<string, unknown>;
}

export function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new BadRequestError(`Field "${field}" must be a non-empty string.`);
  }
  return value.trim();
}

export function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw new BadRequestError(`Field "${field}" must be a string.`);
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function optionalBoolean(value: unknown, field: string): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'boolean') {
    throw new BadRequestError(`Field "${field}" must be a boolean.`);
  }
  return value;
}

export function requirePositiveDecimal(value: unknown, field: string): Prisma.Decimal {
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new BadRequestError(`Field "${field}" must be a positive decimal.`);
  }
  const str = String(value).trim();
  if (!/^\d+(\.\d+)?$/.test(str)) {
    throw new BadRequestError(`Field "${field}" must be a valid positive decimal.`);
  }
  const dec = new Prisma.Decimal(str);
  if (dec.lte(0)) {
    throw new BadRequestError(`Field "${field}" must be greater than zero.`);
  }
  return dec;
}

export function requireNonNegativeDecimal(value: unknown, field: string): Prisma.Decimal {
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new BadRequestError(`Field "${field}" must be a non-negative decimal.`);
  }
  const str = String(value).trim();
  if (!/^\d+(\.\d+)?$/.test(str)) {
    throw new BadRequestError(`Field "${field}" must be a valid non-negative decimal.`);
  }
  const dec = new Prisma.Decimal(str);
  if (dec.lt(0)) {
    throw new BadRequestError(`Field "${field}" cannot be negative.`);
  }
  return dec;
}

export function requireSignedNonZeroDecimal(value: unknown, field: string): Prisma.Decimal {
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new BadRequestError(`Field "${field}" must be a non-zero decimal.`);
  }
  const str = String(value).trim();
  if (!/^-?\d+(\.\d+)?$/.test(str)) {
    throw new BadRequestError(`Field "${field}" must be a valid decimal.`);
  }
  const dec = new Prisma.Decimal(str);
  if (dec.isZero()) {
    throw new BadRequestError(`Field "${field}" cannot be zero.`);
  }
  return dec;
}

export function requireDate(value: unknown, field: string): Date {
  if (typeof value !== 'string' || !value.trim()) {
    throw new BadRequestError(`Field "${field}" must be an ISO date string.`);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestError(`Field "${field}" is not a valid date.`);
  }
  return date;
}

export function optionalDate(value: unknown, field: string): Date | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  return requireDate(value, field);
}

export function requireEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new BadRequestError(`Field "${field}" must be one of: ${allowed.join(', ')}.`);
  }
  return value as T;
}

export function requireParamId(value: unknown, name = 'id'): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new BadRequestError(`Route parameter "${name}" is required.`);
  }
  return value.trim();
}
