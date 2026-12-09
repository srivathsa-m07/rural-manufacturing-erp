import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env.js';
import { UnauthorizedError } from '../../lib/http.js';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  roleCode: string;
  permissions: readonly string[];
  clusterId: string | null;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
  jti: string;
}

export interface SignAccessTokenInput {
  sub: string;
  email: string;
  roleCode: string;
  permissions: readonly string[];
  clusterId: string | null;
  ttlSeconds?: number;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function signHmacSha256(data: string, secret: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

export function signAccessToken(input: SignAccessTokenInput): string {
  const now = Math.floor(Date.now() / 1000);
  const ttl = input.ttlSeconds ?? env.accessTokenTtlSeconds;

  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload: AccessTokenPayload = {
    sub: input.sub,
    email: input.email,
    roleCode: input.roleCode,
    permissions: input.permissions,
    clusterId: input.clusterId,
    iss: env.jwtIssuer,
    aud: env.jwtAudience,
    iat: now,
    exp: now + ttl,
    jti: randomUUID(),
  };

  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${header}.${encodedPayload}`;
  const signature = signHmacSha256(signingInput, env.jwtAccessSecret);
  return `${signingInput}.${signature}`;
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new UnauthorizedError('Invalid access token.');
  }

  const [headerPart, payloadPart, signaturePart] = parts;
  if (!headerPart || !payloadPart || !signaturePart) {
    throw new UnauthorizedError('Invalid access token.');
  }

  const expectedSignature = signHmacSha256(`${headerPart}.${payloadPart}`, env.jwtAccessSecret);
  const actualBuf = Buffer.from(signaturePart);
  const expectedBuf = Buffer.from(expectedSignature);

  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    throw new UnauthorizedError('Invalid access token.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
  } catch {
    throw new UnauthorizedError('Invalid access token.');
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new UnauthorizedError('Invalid access token.');
  }

  const payload = parsed as Partial<AccessTokenPayload>;
  const now = Math.floor(Date.now() / 1000);

  if (
    typeof payload.sub !== 'string' ||
    typeof payload.email !== 'string' ||
    typeof payload.roleCode !== 'string' ||
    !Array.isArray(payload.permissions) ||
    payload.iss !== env.jwtIssuer ||
    payload.aud !== env.jwtAudience ||
    typeof payload.exp !== 'number' ||
    payload.exp <= now
  ) {
    throw new UnauthorizedError('Access token is invalid or expired.');
  }

  return payload as AccessTokenPayload;
}

export function generateOpaqueRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRefreshToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}
