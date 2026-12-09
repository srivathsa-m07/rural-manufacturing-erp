# Security Architecture

- **Password Hashing:** `node:crypto` `scrypt` with 16-byte random salt and `timingSafeEqual`.
- **Tokens:** Short-lived HS256 JWT access tokens (`iss`, `aud`, `exp`, `sub`, `jti`) + SHA-256 hashed opaque refresh tokens with family rotation and replay detection.
- **Authorization:** Deny-by-default RBAC (`requirePermission`) + cluster isolation (`assertClusterAccess`).
- **HTTP Hardening:** `x-powered-by` disabled, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `100kb` JSON body limit, rate limiting on `/api/v1/auth/*` and `/api/v1/ai/query`, and `X-Request-Id` correlation.
