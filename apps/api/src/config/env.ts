import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envPath = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

function parsePositiveInt(raw: string | undefined, fallback: number, name: string): number {
  if (!raw) {
    return fallback;
  }

  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed) || parsed <= 0) {
    throw new Error(`Invalid ${name} value: "${raw}". Expected a positive integer.`);
  }

  return parsed;
}

function parsePort(rawPort: string | undefined, fallback: number): number {
  const parsed = parsePositiveInt(rawPort, fallback, 'API_PORT');
  if (parsed > 65535) {
    throw new Error(`Invalid API_PORT value: "${String(parsed)}". Expected 1-65535.`);
  }
  return parsed;
}

function resolveJwtSecret(nodeEnv: string): string {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (secret && secret.length >= 32) {
    return secret;
  }
  if (nodeEnv === 'production') {
    throw new Error('JWT_ACCESS_SECRET must be set to at least 32 characters in production.');
  }
  return 'dev-only-insecure-secret-change-before-production';
}

export interface AppEnv {
  nodeEnv: string;
  apiPort: number;
  corsOrigin: string;
  databaseUrl: string | undefined;
  jwtAccessSecret: string;
  jwtIssuer: string;
  jwtAudience: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  geminiApiKey: string | undefined;
  geminiModel: string;
  aiTimeoutMs: number;
}

const nodeEnv = process.env.NODE_ENV ?? 'development';

function parseOptionalNonEmpty(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim();
  return trimmed ? trimmed : undefined;
}

export function parseCorsOrigins(raw: string): string[] {
  const origins = raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);
  return origins.length > 0 ? origins : ['http://localhost:5173'];
}

export const env: AppEnv = {
  nodeEnv,
  apiPort: parsePort(process.env.API_PORT ?? process.env.PORT, 4000),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  databaseUrl: process.env.DATABASE_URL,
  jwtAccessSecret: resolveJwtSecret(nodeEnv),
  jwtIssuer: process.env.JWT_ISSUER ?? 'kottravai-erp-api',
  jwtAudience: process.env.JWT_AUDIENCE ?? 'kottravai-erp-web',
  accessTokenTtlSeconds: parsePositiveInt(
    process.env.ACCESS_TOKEN_TTL_SECONDS,
    900,
    'ACCESS_TOKEN_TTL_SECONDS',
  ),
  refreshTokenTtlDays: parsePositiveInt(
    process.env.REFRESH_TOKEN_TTL_DAYS,
    7,
    'REFRESH_TOKEN_TTL_DAYS',
  ),
  geminiApiKey: parseOptionalNonEmpty(process.env.GEMINI_API_KEY),
  geminiModel: parseOptionalNonEmpty(process.env.GEMINI_MODEL) ?? 'gemini-2.5-flash',
  aiTimeoutMs: parsePositiveInt(process.env.AI_TIMEOUT_MS, 20_000, 'AI_TIMEOUT_MS'),
};
