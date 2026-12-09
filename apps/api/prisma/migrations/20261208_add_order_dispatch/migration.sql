-- CreateTable
CREATE TABLE "OrderDispatch" (
    "id" TEXT NOT NULL,
    "salesOrderId" TEXT NOT NULL,
    "dispatchNumber" TEXT NOT NULL,
    "dispatchedDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveredDate" TIMESTAMP(3),
    "carrier" TEXT,
    "trackingNumber" TEXT,
    "quantityDispatched" DECIMAL(14,3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DISPATCHED',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderDispatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrderDispatch_dispatchNumber_key" ON "OrderDispatch"("dispatchNumber");

-- CreateIndex
CREATE INDEX "OrderDispatch_salesOrderId_idx" ON "OrderDispatch"("salesOrderId");

-- CreateIndex
CREATE INDEX "OrderDispatch_status_idx" ON "OrderDispatch"("status");

-- AddForeignKey
ALTER TABLE "OrderDispatch" ADD CONSTRAINT "OrderDispatch_salesOrderId_fkey" FOREIGN KEY ("salesOrderId") REFERENCES "SalesOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
