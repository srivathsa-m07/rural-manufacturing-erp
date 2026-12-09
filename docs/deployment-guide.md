# Deployment Guide

1. Provision PostgreSQL 16+ and set `DATABASE_URL`, `JWT_ACCESS_SECRET` (>= 32 chars), and `CORS_ORIGIN`.
2. Build images using `infra/Dockerfile.api` and `infra/Dockerfile.web`.
3. Run `pnpm db:deploy` (`prisma migrate deploy`) before starting the API.
4. Verify `GET /health` (`200`) and `GET /api/v1/ready` (`200`).
