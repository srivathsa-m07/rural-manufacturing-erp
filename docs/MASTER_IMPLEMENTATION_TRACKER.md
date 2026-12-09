# Master Implementation Tracker — Kottravai Rural Manufacturing ERP

| Module / Feature                                                   | Backend | Frontend | Integrated | Automated Tests    | Live DB Verified | Status                             |
| ------------------------------------------------------------------ | ------- | -------- | ---------- | ------------------ | ---------------- | ---------------------------------- |
| Auth & RBAC (`scrypt`, JWT, refresh rotation, cluster isolation)   | Yes     | Yes      | Yes        | Passed (in-memory) | Blocked          | Implemented, DB-pending            |
| Organization, Clusters, Users, Roles, Audit Logs                   | Yes     | Yes      | Yes        | Passed             | Blocked          | Implemented, DB-pending            |
| Customers, Products & Sales Orders                                 | Yes     | Yes      | Yes        | Passed (in-memory) | Blocked          | Implemented, DB-pending            |
| Suppliers, Purchase Orders, Goods Receipts & Inventory Ledger      | Yes     | Yes      | Yes        | Passed (mocked tx) | Blocked          | Implemented, DB-pending            |
| BOM & Material Planning                                            | Yes     | Yes      | Yes        | Passed (unit)      | Blocked          | Implemented, DB-pending            |
| Production Plans, Batches, Material Issue, Assignments & Work Logs | Yes     | Yes      | Yes        | Passed (in-memory) | Blocked          | Implemented, DB-pending            |
| Quality Inspections                                                | Yes     | Yes      | Yes        | Passed (in-memory) | Blocked          | Implemented, DB-pending            |
| Artisans, Attendance, Work Rates, Earnings & Payments              | Yes     | Yes      | Yes        | Passed (in-memory) | Blocked          | Implemented, DB-pending            |
| Notifications & Operational Alerts                                 | Yes     | Yes      | Yes        | Passed             | Blocked          | Implemented, DB-pending            |
| Global Search & CSV Stock Export                                   | Yes     | Yes      | Yes        | Passed             | Blocked          | Implemented, DB-pending            |
| Read-Only Grounded AI Assistant                                    | Yes     | Yes      | Yes        | Passed (fallback)  | Blocked          | Implemented, live LLM unconfigured |

## Independent Verification Notes (Latest)

- **Fixed Defects:**
  - Included `dispatches: true` in `getSalesOrderById` ([sales-orders.service.ts](file:///D:/KOTTRAVAI/apps/api/src/modules/orders/sales-orders.service.ts)).
  - Removed duplicate `selectedOrder` detail blocks and aligned dispatch form status guard (`CONFIRMED` / `IN_PRODUCTION`) in [OrdersPage.tsx](file:///D:/KOTTRAVAI/apps/web/src/pages/OrdersPage.tsx).
- **Unresolved / Remaining Work:**
  - `OrderDispatch` migration SQL is prepared at [migration.sql](file:///D:/KOTTRAVAI/apps/api/prisma/migrations/20261208_add_order_dispatch/migration.sql); `prisma migrate deploy` and live PostgreSQL integration tests (`test:db`) remain **blocked** until PostgreSQL/Docker is available.
  - Playwright browser E2E tests remain **blocked** until a running database + app server are available.
