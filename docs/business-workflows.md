# Business Workflows

## 1. Sales Order Lifecycle

`DRAFT` → `CONFIRMED` → `IN_PRODUCTION` → `FULFILLED` (or `CANCELLED` from non-terminal states). Line totals and order `totalAmount` are computed server-side using `Decimal(14, 2)`.

## 2. Procurement & Goods Receipt

`PurchaseOrder`: `DRAFT` → `ISSUED` → `PARTIALLY_RECEIVED` / `RECEIVED` (or `CANCELLED`).
`GoodsReceipt` runs inside a `Serializable` transaction: validates `receivedQuantity <= orderedQuantity - alreadyReceived`, creates `GoodsReceipt` + `GoodsReceiptItem`, posts `RECEIPT` movements to `InventoryMovement`, and updates `PurchaseOrder.status`.

## 3. Inventory Movement Ledger

Stock is derived from `SUM(InventoryMovement.quantityDelta)` grouped by item and `InventoryLocation`. Negative stock is prevented inside `Serializable` transactions.

## 4. Production & Quality

`ProductionPlan` → `ProductionBatch` (`PLANNED` → `IN_PROGRESS` → `COMPLETED` | `HOLD` | `CANCELLED`) → `WorkAssignment` → `WorkLog` (increments `ProductionBatch.producedQuantity`) → `QualityInspection` (`PENDING` | `PASSED` | `FAILED` | `REWORK`).

## 5. Artisan Earnings & Payments

`WorkRate` (`PER_UNIT`, `PER_HOUR`, `PER_DAY`) → `ArtisanEarning` (snapshots `appliedRateAmount` and enforces unique `workLogId`) → `PaymentRecord` (links unpaid earnings atomically inside a `Serializable` transaction).
