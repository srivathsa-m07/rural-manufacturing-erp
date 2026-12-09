# Rural Manufacturing ERP — Initial Data Model

**Schema location:** [`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma)  
**Database:** PostgreSQL (via Prisma ORM)

---

## 1. Entity Groups & Relationships

### A. Shared Foundation

- **`Role` & `User`**: Users belong to a `Role` (`onDelete: Restrict`) and optionally to an `ArtisanCluster` (`onDelete: SetNull`).
- **`ArtisanCluster`**: Represents a rural manufacturing cluster (`code`, `name`, `region?`) without assuming internal sub-unit hierarchy.
- **`Customer` & `Supplier`**: External trading partners linked to `SalesOrder` and `PurchaseOrder` respectively.
- **`Product` & `RawMaterial`**: Finished goods (`sku`, `standardUnitPrice`) and raw inputs (`sku`, `standardUnitCost`) with `Decimal` precision.
- **`InventoryLocation`**: Physical or logical storage locations, optionally scoped to an `ArtisanCluster`.

### B. Orders & Procurement

- **`SalesOrder` & `SalesOrderItem`**: Customer orders (`orderNumber`, `status: SalesOrderStatus`, `totalAmount`) and line items referencing `Product`.
- **`PurchaseOrder` & `PurchaseOrderItem`**: Supplier orders (`poNumber`, `status: PurchaseOrderStatus`, `totalAmount`) and line items referencing `RawMaterial`.
- **`GoodsReceipt` & `GoodsReceiptItem`**: Physical receipt of raw materials against a `PurchaseOrder` and `PurchaseOrderItem` into an `InventoryLocation`.

### C. Inventory (Authoritative Movement Ledger)

- **`InventoryMovement`**: Immutable-style ledger recording `RECEIPT`, `ISSUE`, and `ADJUSTMENT` movements for either `RAW_MATERIAL` or `FINISHED_PRODUCT` at an `InventoryLocation`.
- **Derived Stock**: No mutable `stockBalance` column is stored. Current on-hand stock for any item at any location is derived by summing `quantityDelta`:
  ```sql
  SELECT location_id, item_type, raw_material_id, product_id, SUM(quantity_delta) AS on_hand
  FROM "InventoryMovement"
  GROUP BY location_id, item_type, raw_material_id, product_id;
  ```
  Receipts and positive adjustments use positive `quantityDelta`; issues and negative adjustments use negative `quantityDelta`.

### D. Production

- **`ProductionPlan`**: Groups production batches, optionally linked to a `SalesOrder` and/or `ArtisanCluster`.
- **`ProductionBatch`**: Tracks manufacturing of a `Product` (`targetQuantity`, `producedQuantity`, `status: ProductionBatchStatus`).
- **`WorkAssignment`**: Assigns a portion of a `ProductionBatch` to an `Artisan`.
- **`WorkLog`**: Records actual work completed (`quantityCompleted`, `hoursWorked?`, `workDate`) against a `WorkAssignment` and `ProductionBatch`.

### E. Quality

- **`QualityInspection`**: Linked to `ProductionBatch` (`inspectionNumber`, `outcome: QualityOutcome`, `inspectedQuantity`, `rejectedQuantity`, `inspectorId?`).

### F. Artisan Work & Payments

- **`Artisan`**: Cluster-scoped artisan profile (`artisanCode`, `fullName`, optional `userId`), without storing sensitive personal or banking details.
- **`AttendanceRecord`**: Daily attendance per artisan (`@@unique([artisanId, attendanceDate])`, `status: AttendanceStatus`).
- **`WorkRate`**: Configurable rate (`PER_UNIT`, `PER_HOUR`, `PER_DAY`, `rateAmount`, `currency`, `effectiveFrom`, `effectiveTo?`) optionally scoped to `ArtisanCluster` and/or `Product`.
- **`ArtisanEarning`**: Records earned amounts (`appliedRateAmount`, `quantityOrUnits`, `grossAmount`, `status: EarningStatus`). `appliedRateAmount` is snapshotted at creation time so later `WorkRate` updates never alter historical earnings.
- **`PaymentRecord`**: Payout batch/record (`paymentReference`, `totalAmount`, `status: PaymentStatus`, `paidAt?`) linked to one or more `ArtisanEarning` rows.

### G. Governance

- **`AuditLog`**: Records `CREATE`, `UPDATE`, `DELETE`, and `STATUS_CHANGE` events (`entityType`, `entityId`, `actorId?`, `changes` JSON, `occurredAt`).

---

## 2. Key Constraints, Precision & Referential Integrity

- **Monetary & Quantity Precision**:
  - Money (`standardUnitPrice`, `standardUnitCost`, `unitPrice`, `unitCost`, `lineTotal`, `totalAmount`, `grossAmount`): `Decimal(14, 2)`
  - Rates (`rateAmount`, `appliedRateAmount`): `Decimal(14, 4)`
  - Quantities (`quantity`, `orderedQuantity`, `receivedQuantity`, `quantityDelta`, `targetQuantity`, `producedQuantity`, `assignedQuantity`, `quantityCompleted`, `inspectedQuantity`, `rejectedQuantity`, `quantityOrUnits`): `Decimal(14, 3)`
- **Safe Deletion Rules**: Business transactions use `onDelete: Restrict` on required parent relations (`SalesOrder`, `PurchaseOrder`, `GoodsReceipt`, `InventoryMovement`, `ProductionPlan`, `ProductionBatch`, `WorkAssignment`, `WorkLog`, `QualityInspection`, `Artisan`, `AttendanceRecord`, `ArtisanEarning`, `PaymentRecord`). Optional actor/reference fields use `onDelete: SetNull`.
- **Indexes**: Added on foreign keys, status fields, date fields, and composite ledger/lookup keys (`[itemType, rawMaterialId, locationId]`, `[itemType, productId, locationId]`, `[artisanId, attendanceDate]`, `[entityType, entityId]`).

---

## 3. ER Diagram

```mermaid
erDiagram
  Role ||--o{ User : "has"
  ArtisanCluster ||--o{ User : "contains"
  ArtisanCluster ||--o{ Artisan : "contains"
  ArtisanCluster ||--o{ InventoryLocation : "has"
  ArtisanCluster ||--o{ ProductionPlan : "executes"
  ArtisanCluster ||--o{ ProductionBatch : "executes"

  Customer ||--o{ SalesOrder : "places"
  SalesOrder ||--|{ SalesOrderItem : "contains"
  Product ||--o{ SalesOrderItem : "ordered in"

  Supplier ||--o{ PurchaseOrder : "receives"
  PurchaseOrder ||--|{ PurchaseOrderItem : "contains"
  RawMaterial ||--o{ PurchaseOrderItem : "ordered in"
  PurchaseOrder ||--o{ GoodsReceipt : "fulfilled by"
  GoodsReceipt ||--|{ GoodsReceiptItem : "contains"
  InventoryLocation ||--o{ GoodsReceipt : "receives into"

  InventoryLocation ||--o{ InventoryMovement : "tracks"
  RawMaterial ||--o{ InventoryMovement : "moved in"
  Product ||--o{ InventoryMovement : "moved in"

  SalesOrder ||--o{ ProductionPlan : "triggers"
  ProductionPlan ||--o{ ProductionBatch : "schedules"
  Product ||--o{ ProductionBatch : "produces"
  ProductionBatch ||--o{ WorkAssignment : "assigned via"
  Artisan ||--o{ WorkAssignment : "assigned"
  WorkAssignment ||--o{ WorkLog : "logged in"
  ProductionBatch ||--o{ QualityInspection : "inspected by"

  Artisan ||--o{ AttendanceRecord : "records"
  WorkLog ||--o{ ArtisanEarning : "generates"
  WorkRate ||--o{ ArtisanEarning : "rates"
  Artisan ||--o{ ArtisanEarning : "earns"
  PaymentRecord ||--o{ ArtisanEarning : "settles"
  Artisan ||--o{ PaymentRecord : "paid via"
  User ||--o{ AuditLog : "audited"
```

---

## 4. Assumptions & Unresolved Company-Specific Questions

1. **Artisan compensation policy**: Currently modeled neutrally via `WorkRate` (`PER_UNIT`, `PER_HOUR`, `PER_DAY`) + snapshotted `ArtisanEarning` + `PaymentRecord`. Exact payout cycles, deductions, advances, or bonus rules await Kottravai validation.
2. **Cluster internal structure**: `ArtisanCluster` is flat; whether clusters have sub-centers, supervisors, or hierarchical regions is pending confirmation.
3. **Production stages**: `ProductionBatch` and `WorkLog` do not hardcode multi-stage routing (e.g. dyeing, weaving, finishing); if stage-level tracking is required, a `ProductionStage` / routing table can be added later.
4. **Quality rework & scrap**: `QualityInspection` records `outcome` (`PENDING`, `PASSED`, `FAILED`, `REWORK`) and `rejectedQuantity`; how rework batches or scrap movements are handled operationally needs confirmation.
5. **Multi-currency / tax**: `currency` defaults to `"INR"`; GST/tax fields on `SalesOrder` and `PurchaseOrder` are deferred until invoicing requirements are confirmed.
