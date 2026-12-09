# Testing Guide

- **Backend Unit & API Contract Tests:** `pnpm --filter @kottravai/api test` (runs `node:test` via `tsx --test tests/*.test.ts`).
- **Typecheck:** `pnpm typecheck`
- **Lint:** `pnpm lint`
- **Build:** `pnpm build`
- **Format Check:** `pnpm format:check`
