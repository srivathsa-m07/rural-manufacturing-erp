# Deployment Readiness

- **Completed:** Strict TypeScript, ESLint, Prettier, HTTP security headers, `100kb` JSON body limit, `scrypt` password hashing, HS256 JWT + refresh rotation, RBAC + cluster isolation, `infra/docker-compose.yml` for PostgreSQL.
- **Pending before production:** Live PostgreSQL `prisma migrate deploy`, `JWT_ACCESS_SECRET` provisioning, HTTPS/TLS termination, and Kottravai validation of provisional roles, compensation rules, and Tamil/offline requirements.
