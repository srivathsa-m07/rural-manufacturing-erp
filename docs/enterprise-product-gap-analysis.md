# Enterprise Product Gap Analysis

| Module / Capability                        | Classification                     | Evidence / Notes                                                                                   |
| ------------------------------------------ | ---------------------------------- | -------------------------------------------------------------------------------------------------- |
| Authentication & RBAC                      | Implemented & Verified (in-memory) | `scrypt`, HS256 JWT, refresh rotation, `requirePermission`, `assertClusterAccess`                  |
| Organization & Clusters                    | Expanding in this mission          | Adding `/api/v1/org/clusters`, `/api/v1/org/locations`, and `OrgPage`                              |
| Customers, Products & Sales Orders         | Fully connected, DB-pending        | `OrdersPage` ↔ `/api/v1/customers`, `/api/v1/products`, `/api/v1/sales-orders`                     |
| Suppliers, POs, Goods Receipts & Inventory | Fully connected, DB-pending        | `ProcurementInventoryPage` ↔ `/api/v1/suppliers`, `/api/v1/purchase-orders`, `/api/v1/inventory/*` |
| BOM & Material Planning                    | Implementing in this mission       | Adding `BomItem`, `/api/v1/bom/*`, and `BomPage`                                                   |
| Production & Shop-Floor                    | Fully connected, DB-pending        | `ProductionPage` ↔ `/api/v1/production/*` (including `issueMaterialToBatch`)                       |
| Quality Management                         | Fully connected, DB-pending        | `QualityPage` ↔ `/api/v1/quality/inspections`                                                      |
| Artisans, Attendance, Rates & Payments     | Fully connected, DB-pending        | `ArtisansPaymentsPage` ↔ `/api/v1/artisans/*`                                                      |
| Global Search & CSV Export                 | Implementing in this mission       | Adding `/api/v1/search`, `/api/v1/reports/stock.csv`, and topbar search                            |
| Read-Only AI Assistant                     | Implemented & Verified (fallback)  | `AssistantPage` ↔ `/api/v1/ai/query`                                                               |
