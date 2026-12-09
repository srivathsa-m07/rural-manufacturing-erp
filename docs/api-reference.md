# API Reference (`/api/v1`)

All responses use standard envelopes:

- **Success:** `{ "data": <T>, "meta"?: { "page", "pageSize", "total", "totalPages" } }`
- **Error:** `{ "error": { "code": "<CODE>", "message": "<MESSAGE>" } }`

## Health & Readiness

- `GET /health` — Process liveness (`200`)
- `GET /api/v1/health` — API liveness (`200`)
- `GET /api/v1/ready` — Database readiness (`200` or `503`)

## Authentication

- `POST /api/v1/auth/login` — Email/password login (rate-limited)
- `POST /api/v1/auth/refresh` — Rotate refresh token (rate-limited)
- `POST /api/v1/auth/logout` — Revoke refresh token
- `GET /api/v1/auth/me` — Current authenticated user profile

## Customers, Products & Sales Orders

- `GET /api/v1/customers` | `GET /api/v1/customers/:id` | `POST /api/v1/customers` | `PATCH /api/v1/customers/:id`
- `GET /api/v1/products` | `GET /api/v1/products/:id` | `POST /api/v1/products` | `PATCH /api/v1/products/:id`
- `GET /api/v1/sales-orders` | `GET /api/v1/sales-orders/:id` | `POST /api/v1/sales-orders` | `PATCH /api/v1/sales-orders/:id/status`

## Procurement & Inventory

- `GET /api/v1/suppliers` | `POST /api/v1/suppliers`
- `GET /api/v1/purchase-orders` | `POST /api/v1/purchase-orders` | `PATCH /api/v1/purchase-orders/:id/status`
- `POST /api/v1/purchase-orders/goods-receipts`
- `GET /api/v1/inventory/stock` | `GET /api/v1/inventory/movements` | `POST /api/v1/inventory/movements`

## Production & Quality

- `GET /api/v1/production/plans` | `POST /api/v1/production/plans`
- `POST /api/v1/production/batches` | `PATCH /api/v1/production/batches/:id/status`
- `POST /api/v1/production/assignments`
- `POST /api/v1/production/work-logs`
- `GET /api/v1/quality/inspections` | `POST /api/v1/quality/inspections`

## Artisans, Attendance, Rates, Earnings & Payments

- `GET /api/v1/artisans` | `POST /api/v1/artisans`
- `POST /api/v1/artisans/attendance`
- `POST /api/v1/artisans/work-rates`
- `POST /api/v1/artisans/earnings` | `PATCH /api/v1/artisans/earnings/:id/status`
- `POST /api/v1/artisans/payments`

## Dashboard

- `GET /api/v1/dashboard/summary` — Permission- and cluster-scoped operational summary
