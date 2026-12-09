import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  AuthTokensResponse,
  AuthUserProfile,
} from '@kottravai/shared';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { ForbiddenError } from '../src/lib/http.js';
import { requirePermission } from '../src/middleware/auth.js';
import type {
  AuthRepository,
  AuthUserRecord,
  CreateRefreshTokenInput,
  RefreshTokenRecord,
} from '../src/modules/auth/auth.repository.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { hashPassword, verifyPassword } from '../src/modules/auth/password.js';
import {
  assertClusterAccess,
  getPermissionsForRole,
  PERMISSIONS,
} from '../src/modules/auth/permissions.js';
import { signAccessToken, verifyAccessToken } from '../src/modules/auth/token.js';

function createInMemoryAuthRepo(users: AuthUserRecord[]): AuthRepository {
  const tokens: RefreshTokenRecord[] = [];
  let seq = 1;

  return {
    findUserByEmail(email: string) {
      return Promise.resolve(users.find((u) => u.email === email) ?? null);
    },
    findUserById(id: string) {
      return Promise.resolve(users.find((u) => u.id === id) ?? null);
    },
    createRefreshToken(input: CreateRefreshTokenInput) {
      const record: RefreshTokenRecord = {
        id: `rt_${String(seq++)}`,
        userId: input.userId,
        tokenHash: input.tokenHash,
        familyId: input.familyId,
        expiresAt: input.expiresAt,
        revokedAt: null,
        replacedById: null,
      };
      tokens.push(record);
      return Promise.resolve(record);
    },
    findRefreshTokenByHash(tokenHash: string) {
      return Promise.resolve(tokens.find((t) => t.tokenHash === tokenHash) ?? null);
    },
    revokeRefreshToken(id: string, revokedAt: Date, replacedById?: string) {
      const found = tokens.find((t) => t.id === id);
      if (found) {
        found.revokedAt = revokedAt;
        if (replacedById) {
          found.replacedById = replacedById;
        }
      }
      return Promise.resolve();
    },
    revokeRefreshTokenFamily(familyId: string, revokedAt: Date) {
      for (const t of tokens) {
        if (t.familyId === familyId && t.revokedAt === null) {
          t.revokedAt = revokedAt;
        }
      }
      return Promise.resolve();
    },
  };
}

void describe('Authentication & RBAC Foundation', () => {
  let baseUrl = '';
  let closeServer: (() => Promise<void>) | undefined;

  before(async () => {
    const passwordHash = await hashPassword('CorrectHorseBattery99!');
    const repo = createInMemoryAuthRepo([
      {
        id: 'user_1',
        email: 'coordinator@example.test',
        fullName: 'Cluster Coordinator',
        passwordHash,
        isActive: true,
        clusterId: 'cluster_a',
        roleCode: 'PRODUCTION_COORDINATOR',
      },
    ]);
    const authService = new AuthService(repo);
    const app = createApp({
      authService,
      authRateLimit: { windowMs: 60_000, maxRequests: 5 },
    });

    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, () => {
        resolve(s);
      });
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${String(address.port)}`;
    closeServer = () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      });
  });

  after(async () => {
    if (closeServer) {
      await closeServer();
    }
  });

  void it('hashes and verifies passwords with scrypt', async () => {
    const hash = await hashPassword('MySecretPass123!');
    assert.equal(hash.startsWith('scrypt:'), true);
    assert.equal(await verifyPassword('MySecretPass123!', hash), true);
    assert.equal(await verifyPassword('WrongPass', hash), false);
  });

  void it('rejects expired and tampered access tokens', () => {
    const expired = signAccessToken({
      sub: 'user_1',
      email: 'coordinator@example.test',
      roleCode: 'PRODUCTION_COORDINATOR',
      permissions: getPermissionsForRole('PRODUCTION_COORDINATOR'),
      clusterId: 'cluster_a',
      ttlSeconds: -10,
    });
    assert.throws(() => verifyAccessToken(expired));
    assert.throws(() => verifyAccessToken('not.a.valid.jwt'));
  });

  void it('enforces permissions (deny-by-default) and cluster isolation', () => {
    assert.deepEqual(getPermissionsForRole('UNKNOWN_ROLE'), []);

    const coordinator = {
      clusterId: 'cluster_a',
      permissions: getPermissionsForRole('PRODUCTION_COORDINATOR'),
    };
    assert.doesNotThrow(() => {
      assertClusterAccess(coordinator, 'cluster_a');
    });
    assert.throws(() => {
      assertClusterAccess(coordinator, 'cluster_b');
    }, ForbiddenError);

    const management = {
      clusterId: null,
      permissions: getPermissionsForRole('MANAGEMENT'),
    };
    assert.doesNotThrow(() => {
      assertClusterAccess(management, 'cluster_b');
    });

    const middleware = requirePermission(PERMISSIONS.PAYMENTS_WRITE);
    let capturedError: unknown;
    middleware(
      {
        authUser: {
          id: 'user_1',
          email: 'coordinator@example.test',
          fullName: 'Cluster Coordinator',
          roleCode: 'PRODUCTION_COORDINATOR',
          permissions: coordinator.permissions,
          clusterId: 'cluster_a',
        },
      } as never,
      {} as never,
      (err?: unknown) => {
        capturedError = err;
      },
    );
    assert.ok(capturedError instanceof ForbiddenError);
  });

  void it('rejects missing or invalid authentication on GET /api/v1/auth/me', async () => {
    const missing = await fetch(`${baseUrl}/api/v1/auth/me`);
    assert.equal(missing.status, 401);

    const invalid = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { authorization: 'Bearer invalid.token.here' },
    });
    assert.equal(invalid.status, 401);
  });

  void it('supports valid login, /me, refresh rotation, reuse detection, and logout', async () => {
    // 1. Invalid login (wrong password and unknown email return generic INVALID_CREDENTIALS)
    const badPass = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'coordinator@example.test', password: 'wrong' }),
    });
    assert.equal(badPass.status, 401);
    const badPassBody = (await badPass.json()) as ApiErrorResponse;
    assert.equal(badPassBody.error.code, 'INVALID_CREDENTIALS');

    // 2. Valid login
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'coordinator@example.test',
        password: 'CorrectHorseBattery99!',
      }),
    });
    assert.equal(loginRes.status, 200);
    const loginBody = (await loginRes.json()) as ApiSuccessResponse<AuthTokensResponse>;
    const firstAccess = loginBody.data.accessToken;
    const firstRefresh = loginBody.data.refreshToken;

    // 3. GET /api/v1/auth/me
    const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { authorization: `Bearer ${firstAccess}` },
    });
    assert.equal(meRes.status, 200);
    const meBody = (await meRes.json()) as ApiSuccessResponse<AuthUserProfile>;
    assert.equal(meBody.data.email, 'coordinator@example.test');
    assert.equal(meBody.data.clusterId, 'cluster_a');

    // 4. Refresh rotation
    const refreshRes = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: firstRefresh }),
    });
    assert.equal(refreshRes.status, 200);
    const refreshBody = (await refreshRes.json()) as ApiSuccessResponse<AuthTokensResponse>;
    const secondRefresh = refreshBody.data.refreshToken;
    assert.notEqual(secondRefresh, firstRefresh);

    // 5. Reuse of rotated token revokes the entire family
    const reuseRes = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: firstRefresh }),
    });
    assert.equal(reuseRes.status, 401);
    const reuseBody = (await reuseRes.json()) as ApiErrorResponse;
    assert.equal(reuseBody.error.code, 'REFRESH_TOKEN_REUSED');

    // 6. Logout revokes session
    const logoutRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: secondRefresh }),
    });
    assert.equal(logoutRes.status, 200);
  });

  void it('rate limits excessive auth requests with 429', async () => {
    let hit429 = false;
    for (let i = 0; i < 6; i++) {
      const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'nobody@example.test', password: 'wrong' }),
      });
      if (res.status === 429) {
        hit429 = true;
        break;
      }
    }
    assert.equal(hit429, true);
  });
});
