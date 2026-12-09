# Kottravai Rural Manufacturing ERP — Hackathon Presentation (CS-05)

## 1. Problem & Context

- **Challenge (CS-05):** Village-level artisan clusters need unified visibility across customer orders, raw-material stock, production batches, quality checks, and artisan attendance/earnings—without losing financial or inventory accuracy.
- **Kottravai Context:** Women-led rural handicraft enterprise in Tamil Nadu (terracotta, coconut shell, banana fiber, palm leaf). _Note: Internal payroll, tax, and Tamil/offline policies are kept configurable pending company validation._

## 2. Solution Architecture

- **Modular Monolith (`pnpm` workspaces):** React + Vite frontend (`apps/web`), Express + TypeScript REST API (`apps/api`), PostgreSQL + Prisma (`schema.prisma`), shared TypeScript contracts (`packages/shared`).
- **Security & Isolation:** `scrypt` password hashing, HS256 JWT + SHA-256 refresh-token rotation with replay detection, deny-by-default RBAC, and cluster-level data isolation.

## 3. Core Engineering Safeguards

- **Derived Inventory Ledger:** Stock is computed from `SUM(InventoryMovement.quantityDelta)` inside `Serializable` transactions—preventing negative stock and over-receipts.
- **Exact Decimal Financials:** `Prisma.Decimal` for all money/rates/quantities; `ArtisanEarning` snapshots `appliedRateAmount` and enforces unique `workLogId`; `PaymentRecord` atomically settles unpaid earnings.
- **Read-Only Grounded AI Assistant:** Uses allowlisted, permission- & cluster-scoped Prisma queries; rejects prompt-injection/write attempts (`403 AI_READ_ONLY_VIOLATION`).

## 4. Verified Evidence

- `pnpm typecheck`, `pnpm lint` (0 errors, 0 warnings), `pnpm build`, `pnpm format:check` all pass.
- `28/28` backend tests (6 suites) and `4/4` frontend tests (1 suite) pass (mocked/in-memory).
- Live PostgreSQL migration (`test:db`) and browser E2E remain pending Docker Desktop / PostgreSQL startup.
