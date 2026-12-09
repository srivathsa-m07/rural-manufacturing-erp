# Developer Handover Guide — Kottravai Rural Manufacturing ERP

## 1. Repository & Stack

- **Monorepo:** `pnpm` workspaces (`apps/api`, `apps/web`, `packages/shared`)
- **Backend:** Node.js 24 + TypeScript + Express 5 + Prisma 6 + PostgreSQL
- **Frontend:** React 19 + TypeScript + Vite 8
- **Shared Contracts:** `packages/shared` (`API_ROUTES`, `ApiSuccessResponse`, `ApiErrorResponse`, `AuthTokensResponse`, `HealthCheckResponse`, `ReadinessCheckResponse`, `AiQueryResponse`)

## 2. CS-05 Requirement Traceability

1. **Orders & Customers:** `apps/api/src/modules/orders/*` ↔ `apps/web/src/pages/OrdersPage.tsx`
2. **Procurement & Inventory:** `apps/api/src/modules/procurement/*`, `apps/api/src/modules/inventory/*` ↔ `apps/web/src/pages/ProcurementInventoryPage.tsx`
3. **Production Planning & Workflow:** `apps/api/src/modules/production/*` ↔ `apps/web/src/pages/ProductionPage.tsx`
4. **Quality Monitoring:** `apps/api/src/modules/quality/*` ↔ `apps/web/src/pages/QualityPage.tsx`
5. **Artisan Attendance, Work & Payments:** `apps/api/src/modules/artisans/*` ↔ `apps/web/src/pages/ArtisansPaymentsPage.tsx`
6. **Operational Dashboard & Read-Only AI:** `apps/api/src/modules/dashboard/*`, `apps/api/src/modules/ai/*` ↔ `DashboardPage.tsx`, `AssistantPage.tsx`

## 3. Key Commands

- `pnpm dev` — Start API (`:4000`) and Web (`:5173`)
- `pnpm build` — Build `shared`, `api`, and `web`
- `pnpm typecheck` / `pnpm lint` / `pnpm format:check`
- `pnpm --filter @kottravai/api test` / `pnpm --filter @kottravai/web test`
- `pnpm db:migrate` / `pnpm --filter @kottravai/api test:db` (requires running PostgreSQL)
