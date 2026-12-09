import { Prisma } from '@prisma/client';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { prisma, disconnectDatabase } from '../src/lib/prisma.js';
import * as artisansService from '../src/modules/artisans/artisans.service.js';
import { getPermissionsForRole } from '../src/modules/auth/permissions.js';
import { getOperationalSummary } from '../src/modules/dashboard/dashboard.service.js';
import { getStockSummary } from '../src/modules/inventory/inventory.service.js';
import * as customersService from '../src/modules/orders/customers.service.js';
import * as productsService from '../src/modules/orders/products.service.js';
import * as salesOrdersService from '../src/modules/orders/sales-orders.service.js';
import * as procurementService from '../src/modules/procurement/procurement.service.js';
import * as productionService from '../src/modules/production/production.service.js';
import * as qualityService from '../src/modules/quality/quality.service.js';

const hasLiveDb = Boolean(process.env.DATABASE_URL);

void describe('PostgreSQL End-to-End ERP Workflow Integration', { skip: !hasLiveDb }, () => {
  const principal = {
    clusterId: null,
    permissions: getPermissionsForRole('MANAGEMENT'),
  };
  const suffix = String(Date.now());

  before(async () => {
    await prisma.$connect();
  });

  after(async () => {
    await disconnectDatabase();
  });

  void it('executes full Customer -> Order -> Procurement -> Inventory -> Production -> Quality -> Artisan -> Payment -> Dashboard -> AuditLog flow', async () => {
    const cluster = await prisma.artisanCluster.create({
      data: { code: `CL-${suffix}`, name: `Test Cluster ${suffix}` },
    });
    const location = await prisma.inventoryLocation.create({
      data: { code: `LOC-${suffix}`, name: `Test Store ${suffix}`, clusterId: cluster.id },
    });
    const rawMaterial = await prisma.rawMaterial.create({
      data: {
        sku: `RM-${suffix}`,
        name: 'Cotton Yarn',
        unitOfMeasure: 'KG',
        standardUnitCost: new Prisma.Decimal('120.00'),
      },
    });

    const customer = await customersService.createCustomer(
      { code: `CUST-${suffix}`, name: 'Test Buyer' },
      'e2e-actor',
    );
    const product = await productsService.createProduct(
      {
        sku: `PROD-${suffix}`,
        name: 'Handwoven Stole',
        unitOfMeasure: 'PCS',
        standardUnitPrice: new Prisma.Decimal('450.00'),
      },
      'e2e-actor',
    );
    const order = await salesOrdersService.createSalesOrder(
      {
        orderNumber: `SO-${suffix}`,
        customerId: customer.id,
        items: [{ productId: product.id, quantity: new Prisma.Decimal('10.000') }],
      },
      'e2e-actor',
    );
    assert.equal(order.totalAmount.toString(), '4500');

    const supplier = await procurementService.createSupplier(
      { code: `SUP-${suffix}`, name: 'Yarn Supplier' },
      'e2e-actor',
    );
    const po = await procurementService.createPurchaseOrder(
      {
        poNumber: `PO-${suffix}`,
        supplierId: supplier.id,
        items: [{ rawMaterialId: rawMaterial.id, orderedQuantity: new Prisma.Decimal('25.000') }],
      },
      'e2e-actor',
    );
    await procurementService.transitionPurchaseOrderStatus(po.id, 'ISSUED', 'e2e-actor');
    await procurementService.recordGoodsReceipt(
      {
        receiptNumber: `GRN-${suffix}`,
        purchaseOrderId: po.id,
        locationId: location.id,
        items: [
          {
            purchaseOrderItemId: po.items[0]?.id ?? '',
            receivedQuantity: new Prisma.Decimal('25.000'),
          },
        ],
      },
      'e2e-actor',
    );

    const stock = await getStockSummary({ locationId: location.id });
    assert.equal(stock[0]?.onHandQuantity, '25');

    const plan = await productionService.createProductionPlan(
      { planNumber: `PLAN-${suffix}`, clusterId: cluster.id, salesOrderId: order.id },
      principal,
      'e2e-actor',
    );
    const batch = await productionService.createProductionBatch(
      {
        batchNumber: `BATCH-${suffix}`,
        productionPlanId: plan.id,
        productId: product.id,
        targetQuantity: new Prisma.Decimal('10.000'),
      },
      principal,
      'e2e-actor',
    );
    const artisan = await artisansService.createArtisan(
      { artisanCode: `ART-${suffix}`, fullName: 'Test Artisan', clusterId: cluster.id },
      principal,
      'e2e-actor',
    );
    const assignment = await productionService.createWorkAssignment(
      {
        productionBatchId: batch.id,
        artisanId: artisan.id,
        assignedQuantity: new Prisma.Decimal('10.000'),
      },
      principal,
      'e2e-actor',
    );
    const workLog = await productionService.recordWorkLog(
      {
        workAssignmentId: assignment.id,
        workDate: new Date(),
        quantityCompleted: new Prisma.Decimal('10.000'),
      },
      principal,
      'e2e-actor',
    );
    const inspection = await qualityService.createQualityInspection(
      {
        inspectionNumber: `QI-${suffix}`,
        productionBatchId: batch.id,
        outcome: 'PASSED',
        inspectedQuantity: new Prisma.Decimal('10.000'),
        rejectedQuantity: new Prisma.Decimal('0.000'),
      },
      'e2e-actor',
    );
    assert.equal(inspection.outcome, 'PASSED');

    const rate = await artisansService.createWorkRate(
      {
        clusterId: cluster.id,
        productId: product.id,
        rateBasis: 'PER_UNIT',
        rateAmount: new Prisma.Decimal('85.0000'),
        effectiveFrom: new Date(),
      },
      'e2e-actor',
    );
    const earning = await artisansService.createArtisanEarning(
      {
        artisanId: artisan.id,
        workLogId: workLog.id,
        workRateId: rate.id,
        quantityOrUnits: new Prisma.Decimal('10.000'),
        earnedDate: new Date(),
      },
      'e2e-actor',
    );
    assert.equal(earning.grossAmount.toString(), '850');

    const payment = await artisansService.createPaymentRecord(
      {
        paymentReference: `PAY-${suffix}`,
        artisanId: artisan.id,
        earningIds: [earning.id],
      },
      'e2e-actor',
    );
    assert.equal(payment.totalAmount.toString(), '850');

    const summary = await getOperationalSummary(principal);
    assert.ok(summary.salesOrders);

    const auditCount = await prisma.auditLog.count({ where: { actorId: 'e2e-actor' } });
    assert.ok(auditCount >= 10);
  });
});
