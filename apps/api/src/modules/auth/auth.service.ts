import type { AuthTokensResponse, AuthUserProfile } from '@kottravai/shared';
import { randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { BadRequestError, UnauthorizedError } from '../../lib/http.js';
import {
  prismaAuthRepository,
  type AuthRepository,
  type AuthUserRecord,
} from './auth.repository.js';
import { verifyPassword } from './password.js';
import { getPermissionsForRole } from './permissions.js';
import { generateOpaqueRefreshToken, hashRefreshToken, signAccessToken } from './token.js';

function toUserProfile(user: AuthUserRecord): AuthUserProfile {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    roleCode: user.roleCode,
    permissions: getPermissionsForRole(user.roleCode),
    clusterId: user.clusterId,
  };
}

function refreshExpiryDate(): Date {
  return new Date(Date.now() + env.refreshTokenTtlDays * 24 * 60 * 60 * 1000);
}

export class AuthService {
  private readonly repo: AuthRepository;

  constructor(repo: AuthRepository = prismaAuthRepository) {
    this.repo = repo;
  }

  async login(emailRaw: unknown, passwordRaw: unknown): Promise<AuthTokensResponse> {
    if (typeof emailRaw !== 'string' || typeof passwordRaw !== 'string') {
      throw new BadRequestError('Email and password are required.');
    }

    const email = emailRaw.trim().toLowerCase();
    if (!email || !passwordRaw) {
      throw new BadRequestError('Email and password are required.');
    }

    const user = await this.repo.findUserByEmail(email);
    if (!user || !user.isActive || !user.passwordHash) {
      throw new UnauthorizedError('Invalid credentials.', 'INVALID_CREDENTIALS');
    }

    const valid = await verifyPassword(passwordRaw, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid credentials.', 'INVALID_CREDENTIALS');
    }

    return this.issueTokenPair(user, randomUUID());
  }

  async refresh(refreshTokenRaw: unknown): Promise<AuthTokensResponse> {
    if (typeof refreshTokenRaw !== 'string' || !refreshTokenRaw.trim()) {
      throw new BadRequestError('Refresh token is required.');
    }

    const tokenHash = hashRefreshToken(refreshTokenRaw.trim());
    const stored = await this.repo.findRefreshTokenByHash(tokenHash);
    if (!stored) {
      throw new UnauthorizedError('Invalid refresh token.', 'INVALID_REFRESH_TOKEN');
    }

    const now = new Date();
    if (stored.revokedAt !== null) {
      // Reuse / replay detected: revoke the entire token family.
      await this.repo.revokeRefreshTokenFamily(stored.familyId, now);
      throw new UnauthorizedError('Refresh token has been revoked.', 'REFRESH_TOKEN_REUSED');
    }

    if (stored.expiresAt <= now) {
      await this.repo.revokeRefreshToken(stored.id, now);
      throw new UnauthorizedError('Refresh token has expired.', 'REFRESH_TOKEN_EXPIRED');
    }

    const user = await this.repo.findUserById(stored.userId);
    if (!user || !user.isActive) {
      await this.repo.revokeRefreshTokenFamily(stored.familyId, now);
      throw new UnauthorizedError('Account is inactive or unavailable.', 'INVALID_REFRESH_TOKEN');
    }

    const nextRaw = generateOpaqueRefreshToken();
    const nextRecord = await this.repo.createRefreshToken({
      userId: user.id,
      tokenHash: hashRefreshToken(nextRaw),
      familyId: stored.familyId,
      expiresAt: refreshExpiryDate(),
    });
    await this.repo.revokeRefreshToken(stored.id, now, nextRecord.id);

    const profile = toUserProfile(user);
    const accessToken = signAccessToken({
      sub: profile.id,
      email: profile.email,
      roleCode: profile.roleCode,
      permissions: profile.permissions,
      clusterId: profile.clusterId,
    });

    return {
      accessToken,
      refreshToken: nextRaw,
      expiresInSeconds: env.accessTokenTtlSeconds,
      user: profile,
    };
  }

  async logout(refreshTokenRaw: unknown): Promise<void> {
    if (typeof refreshTokenRaw !== 'string' || !refreshTokenRaw.trim()) {
      throw new BadRequestError('Refresh token is required.');
    }

    const tokenHash = hashRefreshToken(refreshTokenRaw.trim());
    const stored = await this.repo.findRefreshTokenByHash(tokenHash);
    if (stored && stored.revokedAt === null) {
      await this.repo.revokeRefreshToken(stored.id, new Date());
    }
  }

  async getMe(userId: string): Promise<AuthUserProfile> {
    const user = await this.repo.findUserById(userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedError('Account is inactive or unavailable.');
    }
    return toUserProfile(user);
  }

  private async issueTokenPair(
    user: AuthUserRecord,
    familyId: string,
  ): Promise<AuthTokensResponse> {
    const rawRefresh = generateOpaqueRefreshToken();
    await this.repo.createRefreshToken({
      userId: user.id,
      tokenHash: hashRefreshToken(rawRefresh),
      familyId,
      expiresAt: refreshExpiryDate(),
    });

    const profile = toUserProfile(user);
    const accessToken = signAccessToken({
      sub: profile.id,
      email: profile.email,
      roleCode: profile.roleCode,
      permissions: profile.permissions,
      clusterId: profile.clusterId,
    });

    return {
      accessToken,
      refreshToken: rawRefresh,
      expiresInSeconds: env.accessTokenTtlSeconds,
      user: profile,
    };
  }
}
