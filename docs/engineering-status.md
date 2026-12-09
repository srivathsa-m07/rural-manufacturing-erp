# Engineering Status — Kottravai Rural Manufacturing ERP

## Completed

- Monorepo (`pnpm` workspaces), strict TypeScript, ESLint 9 (0 errors, 0 warnings), Prettier, CI workflow.
- PostgreSQL + Prisma domain schema (`apps/api/prisma/schema.prisma`) with `Decimal` precision and `onDelete: Restrict`.
- Authentication (`scrypt`, HS256 JWT, SHA-256 refresh-token rotation & reuse detection, rate limiting).
- RBAC & cluster-level isolation (`requireAuth`, `requirePermission`, `assertClusterAccess`).
- Core ERP modules: Customers, Products, Sales Orders, Suppliers, Purchase Orders, Goods Receipts, Inventory Movement Ledger, Production Plans/Batches/Assignments/WorkLogs, Quality Inspections, Artisans/Attendance/WorkRates/Earnings/Payments, Dashboard, and `AuditLog`.
- React + TypeScript + Vite frontend (`apps/web`) with centralised API client, in-memory token state, and all 5 ERP modules.
- Request correlation IDs (`X-Request-Id`).

## In Progress / Pending

- AI Operational Assistant (read-only, allowlisted queries, provider abstraction, UI).
- Production multi-stage Dockerfiles (`infra/Dockerfile.api`, `infra/Dockerfile.web`).
- Expanded documentation (`security.md`, `deployment-guide.md`, `backup-and-recovery.md`, `ai-assistant.md`, `known-limitations.md`, `decision-log.md`).

## Blocked by External Dependency

- Live PostgreSQL migration (`prisma migrate dev`) and `db-integration.e2e.ts` execution: Docker Desktop daemon is not running and local PostgreSQL 17 credentials are not configured.
