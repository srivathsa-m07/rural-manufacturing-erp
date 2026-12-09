# AI Operational Assistant

- **Endpoint:** `POST /api/v1/ai/query` (authenticated, rate-limited).
- **Architecture:** Question → `requireAuth` → Intent classification → Allowlisted, permission- & cluster-scoped Prisma queries → `AiProvider` (`OpenAiCompatibleProvider` when configured, `GroundedFallbackProvider` otherwise).
- **Safety:** Strictly read-only. Never executes LLM-generated SQL, never mutates ERP records, and rejects prompt-injection or write attempts with `403 AI_READ_ONLY_VIOLATION`.
