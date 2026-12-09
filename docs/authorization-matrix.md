# Authorization Matrix (Provisional)

All business endpoints require `requireAuth` (valid HS256 JWT) and `requirePermission(...)`. Unknown roles receive zero permissions (deny-by-default).

| Role Code                | Permissions                                                                                                                                                             | Cluster Scope    |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `MANAGEMENT`             | All permissions (`cluster:read_all`, `orders:*`, `inventory:*`, `procurement:*`, `production:*`, `quality:*`, `artisans:*`, `payments:*`, `users:manage`, `audit:read`) | All clusters     |
| `ORDER_MANAGER`          | `orders:read`, `orders:write`                                                                                                                                           | Assigned cluster |
| `INVENTORY_PROCUREMENT`  | `inventory:read`, `inventory:write`, `procurement:read`, `procurement:write`                                                                                            | Assigned cluster |
| `PRODUCTION_COORDINATOR` | `production:read`, `production:write`, `inventory:read`                                                                                                                 | Assigned cluster |
| `QUALITY_INSPECTOR`      | `quality:read`, `quality:write`, `production:read`                                                                                                                      | Assigned cluster |
| `ARTISAN_MANAGER`        | `artisans:read`, `artisans:write`, `production:read`                                                                                                                    | Assigned cluster |
| `ACCOUNTS_PAYMENT`       | `payments:read`, `payments:write`, `artisans:read`                                                                                                                      | Assigned cluster |
