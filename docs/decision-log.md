# Decision Log

1. **Modular Monolith (`pnpm` workspaces):** Chosen over microservices for transactional integrity and hackathon velocity.
2. **Derived Inventory Ledger:** Stock is computed from `SUM(InventoryMovement.quantityDelta)` rather than a mutable balance column.
3. **Zero-Dependency Crypto & Testing:** Used Node 24 built-in `node:crypto` (`scrypt`, HMAC-SHA256) and `node:test` to minimize external dependency risk.
4. **Read-Only Grounded AI:** AI assistant uses allowlisted server-side Prisma queries and never executes model-generated SQL.
