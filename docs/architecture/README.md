# Architecture Documentation

## System Overview

- **Style:** Modular Monolith inside a `pnpm` workspace monorepo
- **Frontend:** `apps/web` — React + TypeScript + Vite
- **Backend:** `apps/api` — Node.js + TypeScript (REST API)
- **Shared Contracts:** `packages/shared` — Shared DTOs and API contracts
- **Database & ORM:** PostgreSQL + Prisma (`apps/api/prisma/schema.prisma`)

Architecture Decision Records (ADRs) and module boundary specifications will be added here.
