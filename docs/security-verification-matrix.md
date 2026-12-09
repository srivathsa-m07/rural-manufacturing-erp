# Security Verification Matrix (OWASP ASVS 5.0 Reference)

| Control Area                    | Implementation                                                                                           | Status                            |
| ------------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Password Storage                | `node:crypto` `scrypt` + 16-byte random salt + `timingSafeEqual`                                         | Implemented & Tested              |
| Token Lifecycle                 | Short-lived HS256 JWT (`iss`, `aud`, `exp`, `jti`) + SHA-256 hashed refresh rotation & replay revocation | Implemented & Tested              |
| Access Control                  | Deny-by-default `requirePermission` + `assertClusterAccess`                                              | Implemented & Tested              |
| Input Validation                | Centralized `src/lib/validation.ts` + `100kb` JSON limit                                                 | Implemented & Tested              |
| HTTP Hardening                  | `x-powered-by` disabled, `nosniff`, `DENY`, `no-referrer`, `X-Request-Id`, rate limiting                 | Implemented & Tested              |
| Financial & Inventory Integrity | `Prisma.Decimal` + `Serializable` transactions + `AuditLog`                                              | Implemented (DB live run pending) |
