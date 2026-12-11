import { randomBytes, scryptSync } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { PrismaClient } from '@prisma/client';

const envPath = fileURLToPath(new URL('../.env', import.meta.url));
if (!process.env.DATABASE_URL && existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

const ROLE_CODES = [
  'MANAGEMENT',
  'ORDER_MANAGER',
  'INVENTORY_PROCUREMENT',
  'PRODUCTION_COORDINATOR',
  'QUALITY_INSPECTOR',
  'ARTISAN_MANAGER',
  'ACCOUNTS_PAYMENT',
];

function hashPasswordSync(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function daysFromNow(days) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

function utcDateOnly(daysOffset) {
  const date = daysFromNow(daysOffset);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export async function seedEnterpriseDemoData(tx, adminUserId) {
  const roles = await tx.role.findMany();
  const roleByCode = new Map(roles.map((r) => [r.code, r.id]));

  // 1. Artisan Clusters
  const mdrCluster = await tx.artisanCluster.create({
    data: { code: 'CL-MDR', name: 'Madurai Weaving Cluster', region: 'Madurai, Tamil Nadu' },
  });
  const krrCluster = await tx.artisanCluster.create({
    data: { code: 'CL-KRR', name: 'Karur Textile Cluster', region: 'Karur, Tamil Nadu' },
  });
  const slmCluster = await tx.artisanCluster.create({
    data: {
      code: 'CL-SLM',
      name: 'Salem Bamboo & Fiber Cluster',
      region: 'Salem, Tamil Nadu',
    },
  });
  const tvlCluster = await tx.artisanCluster.create({
    data: {
      code: 'CL-TVL',
      name: 'Tirunelveli Palm-Leaf Cluster',
      region: 'Tirunelveli, Tamil Nadu',
    },
  });

  // 2. Staff directory users (passwordHash null: assign credentials via Org UI when needed)
  const staffSpecs = [
    {
      email: 'coord.madurai@kottravai.local',
      fullName: 'Anitha Natarajan',
      roleCode: 'PRODUCTION_COORDINATOR',
      clusterId: mdrCluster.id,
    },
    {
      email: 'coord.karur@kottravai.local',
      fullName: 'Senthil Kumar',
      roleCode: 'PRODUCTION_COORDINATOR',
      clusterId: krrCluster.id,
    },
    {
      email: 'coord.salem@kottravai.local',
      fullName: 'Revathi Balasubramanian',
      roleCode: 'PRODUCTION_COORDINATOR',
      clusterId: slmCluster.id,
    },
    {
      email: 'procurement@kottravai.local',
      fullName: 'Karthik Subramanian',
      roleCode: 'INVENTORY_PROCUREMENT',
      clusterId: null,
    },
    {
      email: 'quality@kottravai.local',
      fullName: 'Deepa Rajendran',
      roleCode: 'QUALITY_INSPECTOR',
      clusterId: null,
    },
    {
      email: 'orders@kottravai.local',
      fullName: 'Vigneshwaran M',
      roleCode: 'ORDER_MANAGER',
      clusterId: null,
    },
    {
      email: 'accounts@kottravai.local',
      fullName: 'Lakshmi Narayanan',
      roleCode: 'ACCOUNTS_PAYMENT',
      clusterId: null,
    },
  ];

  const userByEmail = new Map();
  for (const staff of staffSpecs) {
    const roleId = roleByCode.get(staff.roleCode);
    if (!roleId) continue;
    const user = await tx.user.upsert({
      where: { email: staff.email },
      update: {},
      create: {
        email: staff.email,
        fullName: staff.fullName,
        passwordHash: null,
        isActive: true,
        roleId,
        clusterId: staff.clusterId,
      },
    });
    userByEmail.set(staff.email, user);
  }

  const procurementUserId = userByEmail.get('procurement@kottravai.local')?.id ?? adminUserId;
  const qualityUserId = userByEmail.get('quality@kottravai.local')?.id ?? adminUserId;
  const accountsUserId = userByEmail.get('accounts@kottravai.local')?.id ?? adminUserId;
  const mdrCoordUserId = userByEmail.get('coord.madurai@kottravai.local')?.id ?? adminUserId;

  // 3. Customers & Suppliers
  const custSouthCraft = await tx.customer.create({
    data: {
      code: 'CUST-SC',
      name: 'South Craft Retail Co.',
      contactName: 'Priya Venkatesh',
      phone: '+91-98401-22410',
      email: 'buying@southcraft.in',
      address: 'T. Nagar, Chennai, Tamil Nadu',
    },
  });
  const custEcoVibe = await tx.customer.create({
    data: {
      code: 'CUST-EV',
      name: 'EcoVibe Living Exports',
      contactName: 'Rohan Deshmukh',
      phone: '+91-99001-44320',
      email: 'orders@ecovibeliving.com',
      address: 'Indiranagar, Bengaluru, Karnataka',
    },
  });
  const custKaveri = await tx.customer.create({
    data: {
      code: 'CUST-KV',
      name: 'Kaveri Heritage Emporium',
      contactName: 'Meera Krishnan',
      phone: '+91-98940-77112',
      email: 'merchandising@kaveriheritage.in',
      address: 'RS Puram, Coimbatore, Tamil Nadu',
    },
  });
  const custTribes = await tx.customer.create({
    data: {
      code: 'CUST-TR',
      name: 'Tribes India Collective',
      contactName: 'Arvind Menon',
      phone: '+91-98110-55901',
      email: 'procurement@tribescollective.org',
      address: 'Connaught Place, New Delhi',
    },
  });

  const supCbeMill = await tx.supplier.create({
    data: {
      code: 'SUP-CSM',
      name: 'Coimbatore Spinning Mill',
      contactName: 'Sundaravelu P',
      phone: '+91-94430-11220',
      email: 'dispatch@cbespinning.in',
      address: 'Avinashi Road, Coimbatore, Tamil Nadu',
    },
  });
  const supDyeWorks = await tx.supplier.create({
    data: {
      code: 'SUP-NDE',
      name: 'Nilgiri Natural Dye Works',
      contactName: 'Kaviyarasan T',
      phone: '+91-94421-88340',
      email: 'sales@nilgiridyes.in',
      address: 'Mettupalayam, Tamil Nadu',
    },
  });
  const supAgroFiber = await tx.supplier.create({
    data: {
      code: 'SUP-KBF',
      name: 'Kanyakumari Agro-Fiber Co-op',
      contactName: 'Josephine Mary',
      phone: '+91-94860-33219',
      email: 'supply@agrofibercoop.org',
      address: 'Nagercoil, Tamil Nadu',
    },
  });
  await tx.supplier.create({
    data: {
      code: 'SUP-SMP',
      name: 'Salem Craft Packaging Hub',
      contactName: 'Nandhakumar S',
      phone: '+91-97890-61400',
      email: 'orders@salempackaging.in',
      address: 'Hasthampatti, Salem, Tamil Nadu',
    },
  });

  // 4. Products & Raw Materials
  const prdStole = await tx.product.create({
    data: {
      sku: 'PRD-STOLE-01',
      name: 'Handwoven Organic Cotton Stole',
      category: 'Apparel',
      unitOfMeasure: 'PIECE',
      standardUnitPrice: '850.00',
    },
  });
  const prdBasket = await tx.product.create({
    data: {
      sku: 'PRD-BASK-01',
      name: 'Braided Banana Fiber Storage Basket',
      category: 'Home Decor',
      unitOfMeasure: 'PIECE',
      standardUnitPrice: '640.00',
    },
  });
  const prdTote = await tx.product.create({
    data: {
      sku: 'PRD-TOTE-01',
      name: 'Natural Dyed Indigo Khadi Tote Bag',
      category: 'Accessories',
      unitOfMeasure: 'PIECE',
      standardUnitPrice: '520.00',
    },
  });
  const prdMat = await tx.product.create({
    data: {
      sku: 'PRD-MAT-01',
      name: 'Korai Grass Woven Floor Mat',
      category: 'Home Furnishings',
      unitOfMeasure: 'PIECE',
      standardUnitPrice: '920.00',
    },
  });
  const prdPalm = await tx.product.create({
    data: {
      sku: 'PRD-PALM-01',
      name: 'Handcrafted Palm-Leaf Serving Tray Set',
      category: 'Kitchenware',
      unitOfMeasure: 'SET',
      standardUnitPrice: '480.00',
    },
  });

  const rmYarn = await tx.rawMaterial.create({
    data: {
      sku: 'RM-YARN-01',
      name: 'Organic Unbleached Cotton Yarn',
      unitOfMeasure: 'KG',
      standardUnitCost: '380.00',
      reorderThreshold: '50.000',
    },
  });
  const rmDye = await tx.rawMaterial.create({
    data: {
      sku: 'RM-DYE-01',
      name: 'Botanical Indigo Dye Paste',
      unitOfMeasure: 'LITRE',
      standardUnitCost: '620.00',
      reorderThreshold: '20.000',
    },
  });
  const rmFiber = await tx.rawMaterial.create({
    data: {
      sku: 'RM-FIBER-01',
      name: 'Treated Banana Stem Fiber',
      unitOfMeasure: 'KG',
      standardUnitCost: '210.00',
      reorderThreshold: '40.000',
    },
  });
  const rmKhadi = await tx.rawMaterial.create({
    data: {
      sku: 'RM-KHADI-01',
      name: 'Unstitched Khadi Canvas Roll',
      unitOfMeasure: 'METER',
      standardUnitCost: '165.00',
      reorderThreshold: '60.000',
    },
  });
  const rmPalm = await tx.rawMaterial.create({
    data: {
      sku: 'RM-PALM-01',
      name: 'Sun-Dried Palmyra Leaf Strips',
      unitOfMeasure: 'BUNDLE',
      standardUnitCost: '95.00',
      reorderThreshold: '30.000',
    },
  });
  const rmBox = await tx.rawMaterial.create({
    data: {
      sku: 'RM-BOX-01',
      name: 'Recycled Kraft Gift Packaging Box',
      unitOfMeasure: 'PIECE',
      standardUnitCost: '32.00',
      reorderThreshold: '100.000',
    },
  });

  // 5. Inventory Locations
  const locHub = await tx.inventoryLocation.create({
    data: { code: 'LOC-HUB', name: 'Central Distribution Warehouse', clusterId: null },
  });
  const locMdr = await tx.inventoryLocation.create({
    data: { code: 'LOC-MDR', name: 'Madurai Cluster Loom Store', clusterId: mdrCluster.id },
  });
  const locKrr = await tx.inventoryLocation.create({
    data: { code: 'LOC-KRR', name: 'Karur Cluster Dye & Finish Store', clusterId: krrCluster.id },
  });
  const locSlm = await tx.inventoryLocation.create({
    data: { code: 'LOC-SLM', name: 'Salem Fiber Craft Store', clusterId: slmCluster.id },
  });

  // 6. Bill of Materials (BOM)
  await tx.bomItem.createMany({
    data: [
      {
        productId: prdStole.id,
        rawMaterialId: rmYarn.id,
        quantityPerUnit: '0.4500',
        wastagePercent: '5.00',
      },
      {
        productId: prdStole.id,
        rawMaterialId: rmDye.id,
        quantityPerUnit: '0.1500',
        wastagePercent: '8.00',
      },
      {
        productId: prdStole.id,
        rawMaterialId: rmBox.id,
        quantityPerUnit: '1.0000',
        wastagePercent: '2.00',
      },
      {
        productId: prdBasket.id,
        rawMaterialId: rmFiber.id,
        quantityPerUnit: '1.2500',
        wastagePercent: '10.00',
      },
      {
        productId: prdBasket.id,
        rawMaterialId: rmBox.id,
        quantityPerUnit: '1.0000',
        wastagePercent: '2.00',
      },
      {
        productId: prdTote.id,
        rawMaterialId: rmKhadi.id,
        quantityPerUnit: '1.4000',
        wastagePercent: '6.00',
      },
      {
        productId: prdTote.id,
        rawMaterialId: rmDye.id,
        quantityPerUnit: '0.2000',
        wastagePercent: '5.00',
      },
      {
        productId: prdMat.id,
        rawMaterialId: rmFiber.id,
        quantityPerUnit: '1.8000',
        wastagePercent: '8.00',
      },
      {
        productId: prdMat.id,
        rawMaterialId: rmYarn.id,
        quantityPerUnit: '0.2500',
        wastagePercent: '4.00',
      },
      {
        productId: prdPalm.id,
        rawMaterialId: rmPalm.id,
        quantityPerUnit: '3.5000',
        wastagePercent: '10.00',
      },
      {
        productId: prdPalm.id,
        rawMaterialId: rmBox.id,
        quantityPerUnit: '1.0000',
        wastagePercent: '2.00',
      },
    ],
  });

  // 7. Sales Orders & Dispatches
  const so1 = await tx.salesOrder.create({
    data: {
      orderNumber: 'SO-2026-001',
      customerId: custSouthCraft.id,
      status: 'CONFIRMED',
      orderDate: daysFromNow(-18),
      dueDate: daysFromNow(-7),
      totalAmount: '17000.00',
      notes: 'Urgent festive collection order — overdue dispatch follow-up needed.',
      items: {
        create: [
          {
            productId: prdStole.id,
            quantity: '20.000',
            unitPrice: '850.00',
            lineTotal: '17000.00',
          },
        ],
      },
    },
  });

  const so2 = await tx.salesOrder.create({
    data: {
      orderNumber: 'SO-2026-002',
      customerId: custEcoVibe.id,
      status: 'IN_PRODUCTION',
      orderDate: daysFromNow(-12),
      dueDate: daysFromNow(3),
      totalAmount: '23800.00',
      notes: 'Export carton labeling required for Bengaluru consolidation.',
      items: {
        create: [
          {
            productId: prdBasket.id,
            quantity: '25.000',
            unitPrice: '640.00',
            lineTotal: '16000.00',
          },
          {
            productId: prdTote.id,
            quantity: '15.000',
            unitPrice: '520.00',
            lineTotal: '7800.00',
          },
        ],
      },
    },
  });

  const so3 = await tx.salesOrder.create({
    data: {
      orderNumber: 'SO-2026-003',
      customerId: custKaveri.id,
      status: 'IN_PRODUCTION',
      orderDate: daysFromNow(-9),
      dueDate: daysFromNow(14),
      totalAmount: '27600.00',
      notes: 'Natural border finish requested by store buyer.',
      items: {
        create: [
          {
            productId: prdMat.id,
            quantity: '30.000',
            unitPrice: '920.00',
            lineTotal: '27600.00',
          },
        ],
      },
    },
  });

  const so4 = await tx.salesOrder.create({
    data: {
      orderNumber: 'SO-2026-004',
      customerId: custTribes.id,
      status: 'FULFILLED',
      orderDate: daysFromNow(-28),
      dueDate: daysFromNow(-10),
      totalAmount: '29600.00',
      notes: 'Delivered to New Delhi central emporium.',
      items: {
        create: [
          {
            productId: prdPalm.id,
            quantity: '40.000',
            unitPrice: '480.00',
            lineTotal: '19200.00',
          },
          {
            productId: prdTote.id,
            quantity: '20.000',
            unitPrice: '520.00',
            lineTotal: '10400.00',
          },
        ],
      },
    },
  });

  await tx.salesOrder.create({
    data: {
      orderNumber: 'SO-2026-005',
      customerId: custSouthCraft.id,
      status: 'DRAFT',
      orderDate: daysFromNow(-1),
      dueDate: daysFromNow(20),
      totalAmount: '19150.00',
      notes: 'Awaiting buyer confirmation on indigo shade swatch.',
      items: {
        create: [
          {
            productId: prdStole.id,
            quantity: '15.000',
            unitPrice: '850.00',
            lineTotal: '12750.00',
          },
          {
            productId: prdBasket.id,
            quantity: '10.000',
            unitPrice: '640.00',
            lineTotal: '6400.00',
          },
        ],
      },
    },
  });

  const dsp1 = await tx.orderDispatch.create({
    data: {
      salesOrderId: so2.id,
      dispatchNumber: 'DSP-2026-001',
      dispatchedDate: daysFromNow(-1),
      carrier: 'TCI Express Cargo',
      trackingNumber: 'TCI88492011',
      quantityDispatched: '10.000',
      status: 'DISPATCHED',
      notes: 'Partial shipment of 10 braided baskets.',
    },
  });
  const dsp2 = await tx.orderDispatch.create({
    data: {
      salesOrderId: so4.id,
      dispatchNumber: 'DSP-2026-002',
      dispatchedDate: daysFromNow(-14),
      deliveredDate: daysFromNow(-11),
      carrier: 'BlueDart Surface',
      trackingNumber: 'BD77210944',
      quantityDispatched: '40.000',
      status: 'DELIVERED',
      notes: 'Signed POD uploaded by Delhi warehouse.',
    },
  });
  const dsp3 = await tx.orderDispatch.create({
    data: {
      salesOrderId: so4.id,
      dispatchNumber: 'DSP-2026-003',
      dispatchedDate: daysFromNow(-13),
      deliveredDate: daysFromNow(-10),
      carrier: 'BlueDart Surface',
      trackingNumber: 'BD77210988',
      quantityDispatched: '20.000',
      status: 'DELIVERED',
      notes: 'Completed tote bag parcel delivery.',
    },
  });

  // 8. Purchase Orders & Goods Receipts
  const po1 = await tx.purchaseOrder.create({
    data: {
      poNumber: 'PO-2026-001',
      supplierId: supCbeMill.id,
      status: 'PARTIALLY_RECEIVED',
      orderDate: daysFromNow(-14),
      expectedDate: daysFromNow(4),
      totalAmount: '41200.00',
      notes: 'Balance 50 KG organic yarn arriving in second lot.',
      items: {
        create: [
          {
            rawMaterialId: rmYarn.id,
            orderedQuantity: '100.000',
            unitCost: '380.00',
            lineTotal: '38000.00',
          },
          {
            rawMaterialId: rmBox.id,
            orderedQuantity: '100.000',
            unitCost: '32.00',
            lineTotal: '3200.00',
          },
        ],
      },
    },
    include: { items: true },
  });

  await tx.purchaseOrder.create({
    data: {
      poNumber: 'PO-2026-002',
      supplierId: supDyeWorks.id,
      status: 'ISSUED',
      orderDate: daysFromNow(-10),
      expectedDate: daysFromNow(-2),
      totalAmount: '15500.00',
      notes: 'Overdue dye batch — supplier cited rain delay in extraction.',
      items: {
        create: [
          {
            rawMaterialId: rmDye.id,
            orderedQuantity: '25.000',
            unitCost: '620.00',
            lineTotal: '15500.00',
          },
        ],
      },
    },
  });

  const po3 = await tx.purchaseOrder.create({
    data: {
      poNumber: 'PO-2026-003',
      supplierId: supAgroFiber.id,
      status: 'RECEIVED',
      orderDate: daysFromNow(-24),
      expectedDate: daysFromNow(-16),
      totalAmount: '58200.00',
      notes: 'Full consignment received and quality cleared.',
      items: {
        create: [
          {
            rawMaterialId: rmKhadi.id,
            orderedQuantity: '220.000',
            unitCost: '165.00',
            lineTotal: '36300.00',
          },
          {
            rawMaterialId: rmPalm.id,
            orderedQuantity: '120.000',
            unitCost: '95.00',
            lineTotal: '11400.00',
          },
          {
            rawMaterialId: rmFiber.id,
            orderedQuantity: '50.000',
            unitCost: '210.00',
            lineTotal: '10500.00',
          },
        ],
      },
    },
    include: { items: true },
  });

  await tx.purchaseOrder.create({
    data: {
      poNumber: 'PO-2026-004',
      supplierId: supAgroFiber.id,
      status: 'DRAFT',
      orderDate: daysFromNow(-1),
      expectedDate: daysFromNow(10),
      totalAmount: '16800.00',
      notes: 'Draft replenishment PO for Salem basket & Korai mat batches.',
      items: {
        create: [
          {
            rawMaterialId: rmFiber.id,
            orderedQuantity: '80.000',
            unitCost: '210.00',
            lineTotal: '16800.00',
          },
        ],
      },
    },
  });

  const po1YarnItem = po1.items.find((i) => i.rawMaterialId === rmYarn.id);
  const po1BoxItem = po1.items.find((i) => i.rawMaterialId === rmBox.id);
  const grn1 = await tx.goodsReceipt.create({
    data: {
      receiptNumber: 'GRN-2026-001',
      purchaseOrderId: po1.id,
      locationId: locMdr.id,
      receivedById: procurementUserId,
      receivedAt: daysFromNow(-10),
      notes: 'Lot 1 partial receipt of yarn and gift boxes.',
      items: {
        create: [
          {
            purchaseOrderItemId: po1YarnItem.id,
            rawMaterialId: rmYarn.id,
            receivedQuantity: '50.000',
          },
          {
            purchaseOrderItemId: po1BoxItem.id,
            rawMaterialId: rmBox.id,
            receivedQuantity: '100.000',
          },
        ],
      },
    },
  });

  const po3KhadiItem = po3.items.find((i) => i.rawMaterialId === rmKhadi.id);
  const po3PalmItem = po3.items.find((i) => i.rawMaterialId === rmPalm.id);
  const po3FiberItem = po3.items.find((i) => i.rawMaterialId === rmFiber.id);
  const grn2 = await tx.goodsReceipt.create({
    data: {
      receiptNumber: 'GRN-2026-002',
      purchaseOrderId: po3.id,
      locationId: locKrr.id,
      receivedById: procurementUserId,
      receivedAt: daysFromNow(-16),
      notes: 'Full receipt of khadi rolls, palm strips, and banana fiber.',
      items: {
        create: [
          {
            purchaseOrderItemId: po3KhadiItem.id,
            rawMaterialId: rmKhadi.id,
            receivedQuantity: '220.000',
          },
          {
            purchaseOrderItemId: po3PalmItem.id,
            rawMaterialId: rmPalm.id,
            receivedQuantity: '120.000',
          },
          {
            purchaseOrderItemId: po3FiberItem.id,
            rawMaterialId: rmFiber.id,
            receivedQuantity: '50.000',
          },
        ],
      },
    },
  });

  // 9. Production Plans & Batches
  const plan1 = await tx.productionPlan.create({
    data: {
      planNumber: 'PLAN-2026-001',
      clusterId: mdrCluster.id,
      salesOrderId: so1.id,
      status: 'IN_PROGRESS',
      plannedStartDate: daysFromNow(-14),
      plannedEndDate: daysFromNow(-3),
      notes: 'Madurai handloom weaving schedule for South Craft.',
    },
  });
  const plan2 = await tx.productionPlan.create({
    data: {
      planNumber: 'PLAN-2026-002',
      clusterId: slmCluster.id,
      salesOrderId: so2.id,
      status: 'IN_PROGRESS',
      plannedStartDate: daysFromNow(-10),
      plannedEndDate: daysFromNow(2),
      notes: 'Parallel Salem basket + Karur tote production.',
    },
  });
  const plan3 = await tx.productionPlan.create({
    data: {
      planNumber: 'PLAN-2026-003',
      clusterId: krrCluster.id,
      salesOrderId: so3.id,
      status: 'SCHEDULED',
      plannedStartDate: daysFromNow(-4),
      plannedEndDate: daysFromNow(12),
      notes: 'Waiting on additional banana fiber lot.',
    },
  });
  const plan4 = await tx.productionPlan.create({
    data: {
      planNumber: 'PLAN-2026-004',
      clusterId: tvlCluster.id,
      salesOrderId: so4.id,
      status: 'COMPLETED',
      plannedStartDate: daysFromNow(-26),
      plannedEndDate: daysFromNow(-15),
      notes: 'Completed palm-leaf tray export plan.',
    },
  });

  const batchMdr1 = await tx.productionBatch.create({
    data: {
      batchNumber: 'BATCH-MDR-01',
      productionPlanId: plan1.id,
      productId: prdStole.id,
      clusterId: mdrCluster.id,
      targetQuantity: '20.000',
      producedQuantity: '12.000',
      status: 'IN_PROGRESS',
      startedAt: daysFromNow(-12),
    },
  });
  const batchSlm1 = await tx.productionBatch.create({
    data: {
      batchNumber: 'BATCH-SLM-01',
      productionPlanId: plan2.id,
      productId: prdBasket.id,
      clusterId: slmCluster.id,
      targetQuantity: '25.000',
      producedQuantity: '22.000',
      status: 'IN_PROGRESS',
      startedAt: daysFromNow(-9),
    },
  });
  const batchKrr1 = await tx.productionBatch.create({
    data: {
      batchNumber: 'BATCH-KRR-01',
      productionPlanId: plan2.id,
      productId: prdTote.id,
      clusterId: krrCluster.id,
      targetQuantity: '20.000',
      producedQuantity: '20.000',
      status: 'COMPLETED',
      startedAt: daysFromNow(-19),
      completedAt: daysFromNow(-14),
    },
  });
  const batchKrr2 = await tx.productionBatch.create({
    data: {
      batchNumber: 'BATCH-KRR-02',
      productionPlanId: plan3.id,
      productId: prdMat.id,
      clusterId: krrCluster.id,
      targetQuantity: '30.000',
      producedQuantity: '8.000',
      status: 'HOLD',
      startedAt: daysFromNow(-3),
    },
  });
  const batchTvl1 = await tx.productionBatch.create({
    data: {
      batchNumber: 'BATCH-TVL-01',
      productionPlanId: plan4.id,
      productId: prdPalm.id,
      clusterId: tvlCluster.id,
      targetQuantity: '40.000',
      producedQuantity: '40.000',
      status: 'COMPLETED',
      startedAt: daysFromNow(-24),
      completedAt: daysFromNow(-15),
    },
  });

  // 10. Authoritative Inventory Movements Ledger
  await tx.inventoryMovement.createMany({
    data: [
      {
        movementType: 'RECEIPT',
        itemType: 'RAW_MATERIAL',
        rawMaterialId: rmYarn.id,
        locationId: locMdr.id,
        quantityDelta: '50.000',
        referenceType: 'GoodsReceipt',
        referenceId: grn1.id,
        notes: 'Received Lot 1 yarn from Coimbatore Spinning Mill',
        recordedById: procurementUserId,
        occurredAt: daysFromNow(-10),
      },
      {
        movementType: 'ISSUE',
        itemType: 'RAW_MATERIAL',
        rawMaterialId: rmYarn.id,
        locationId: locMdr.id,
        quantityDelta: '-32.000',
        referenceType: 'ProductionBatch',
        referenceId: batchMdr1.id,
        notes: 'Issued yarn to Madurai looms for BATCH-MDR-01 (net on-hand: 18 KG)',
        recordedById: mdrCoordUserId,
        occurredAt: daysFromNow(-8),
      },
      {
        movementType: 'ADJUSTMENT',
        itemType: 'RAW_MATERIAL',
        rawMaterialId: rmDye.id,
        locationId: locKrr.id,
        quantityDelta: '12.000',
        referenceType: 'OpeningBalance',
        notes: 'Opening indigo dye stock at Karur Dye Store',
        recordedById: procurementUserId,
        occurredAt: daysFromNow(-20),
      },
      {
        movementType: 'ISSUE',
        itemType: 'RAW_MATERIAL',
        rawMaterialId: rmDye.id,
        locationId: locKrr.id,
        quantityDelta: '-5.500',
        referenceType: 'ProductionBatch',
        referenceId: batchKrr1.id,
        notes: 'Issued indigo dye paste (net on-hand: 6.5 L)',
        recordedById: procurementUserId,
        occurredAt: daysFromNow(-15),
      },
      {
        movementType: 'RECEIPT',
        itemType: 'RAW_MATERIAL',
        rawMaterialId: rmFiber.id,
        locationId: locSlm.id,
        quantityDelta: '50.000',
        referenceType: 'GoodsReceipt',
        referenceId: grn2.id,
        notes: 'Received treated banana stem fiber',
        recordedById: procurementUserId,
        occurredAt: daysFromNow(-16),
      },
      {
        movementType: 'ISSUE',
        itemType: 'RAW_MATERIAL',
        rawMaterialId: rmFiber.id,
        locationId: locSlm.id,
        quantityDelta: '-36.000',
        referenceType: 'ProductionBatch',
        referenceId: batchSlm1.id,
        notes: 'Issued fiber for basket weaving (net on-hand: 14 KG)',
        recordedById: procurementUserId,
        occurredAt: daysFromNow(-7),
      },
      {
        movementType: 'RECEIPT',
        itemType: 'RAW_MATERIAL',
        rawMaterialId: rmKhadi.id,
        locationId: locKrr.id,
        quantityDelta: '220.000',
        referenceType: 'GoodsReceipt',
        referenceId: grn2.id,
        notes: 'Received Khadi canvas rolls',
        recordedById: procurementUserId,
        occurredAt: daysFromNow(-16),
      },
      {
        movementType: 'ISSUE',
        itemType: 'RAW_MATERIAL',
        rawMaterialId: rmKhadi.id,
        locationId: locKrr.id,
        quantityDelta: '-35.000',
        referenceType: 'ProductionBatch',
        referenceId: batchKrr1.id,
        notes: 'Issued Khadi canvas for tote cutting (net on-hand: 185 M)',
        recordedById: procurementUserId,
        occurredAt: daysFromNow(-15),
      },
      {
        movementType: 'RECEIPT',
        itemType: 'RAW_MATERIAL',
        rawMaterialId: rmPalm.id,
        locationId: locHub.id,
        quantityDelta: '120.000',
        referenceType: 'GoodsReceipt',
        referenceId: grn2.id,
        notes: 'Received sun-dried palmyra strips',
        recordedById: procurementUserId,
        occurredAt: daysFromNow(-16),
      },
      {
        movementType: 'ISSUE',
        itemType: 'RAW_MATERIAL',
        rawMaterialId: rmPalm.id,
        locationId: locHub.id,
        quantityDelta: '-25.000',
        referenceType: 'ProductionBatch',
        referenceId: batchTvl1.id,
        notes: 'Issued palmyra bundles to Tirunelveli cluster',
        recordedById: procurementUserId,
        occurredAt: daysFromNow(-15),
      },
      {
        movementType: 'ADJUSTMENT',
        itemType: 'RAW_MATERIAL',
        rawMaterialId: rmBox.id,
        locationId: locHub.id,
        quantityDelta: '200.000',
        referenceType: 'OpeningBalance',
        notes: 'Opening packaging carton stock',
        recordedById: procurementUserId,
        occurredAt: daysFromNow(-22),
      },
      {
        movementType: 'RECEIPT',
        itemType: 'RAW_MATERIAL',
        rawMaterialId: rmBox.id,
        locationId: locHub.id,
        quantityDelta: '100.000',
        referenceType: 'GoodsReceipt',
        referenceId: grn1.id,
        notes: 'Restocked kraft gift boxes',
        recordedById: procurementUserId,
        occurredAt: daysFromNow(-10),
      },
      {
        movementType: 'ISSUE',
        itemType: 'RAW_MATERIAL',
        rawMaterialId: rmBox.id,
        locationId: locHub.id,
        quantityDelta: '-60.000',
        referenceType: 'OrderDispatch',
        referenceId: dsp2.id,
        notes: 'Packing boxes consumed for Tribes India dispatch',
        recordedById: procurementUserId,
        occurredAt: daysFromNow(-14),
      },
      {
        movementType: 'RECEIPT',
        itemType: 'FINISHED_PRODUCT',
        productId: prdStole.id,
        locationId: locMdr.id,
        quantityDelta: '12.000',
        referenceType: 'ProductionBatch',
        referenceId: batchMdr1.id,
        notes: 'Stoles finished in Madurai awaiting final QC',
        recordedById: mdrCoordUserId,
        occurredAt: daysFromNow(-2),
      },
      {
        movementType: 'RECEIPT',
        itemType: 'FINISHED_PRODUCT',
        productId: prdBasket.id,
        locationId: locSlm.id,
        quantityDelta: '22.000',
        referenceType: 'ProductionBatch',
        referenceId: batchSlm1.id,
        notes: 'Banana fiber baskets received from Salem artisans',
        recordedById: procurementUserId,
        occurredAt: daysFromNow(-3),
      },
      {
        movementType: 'ISSUE',
        itemType: 'FINISHED_PRODUCT',
        productId: prdBasket.id,
        locationId: locSlm.id,
        quantityDelta: '-10.000',
        referenceType: 'OrderDispatch',
        referenceId: dsp1.id,
        notes: 'Dispatched 10 baskets on DSP-2026-001',
        recordedById: procurementUserId,
        occurredAt: daysFromNow(-1),
      },
      {
        movementType: 'RECEIPT',
        itemType: 'FINISHED_PRODUCT',
        productId: prdTote.id,
        locationId: locKrr.id,
        quantityDelta: '20.000',
        referenceType: 'ProductionBatch',
        referenceId: batchKrr1.id,
        notes: 'Finished Khadi totes transferred to hub',
        recordedById: procurementUserId,
        occurredAt: daysFromNow(-14),
      },
      {
        movementType: 'ISSUE',
        itemType: 'FINISHED_PRODUCT',
        productId: prdTote.id,
        locationId: locKrr.id,
        quantityDelta: '-20.000',
        referenceType: 'OrderDispatch',
        referenceId: dsp3.id,
        notes: 'Dispatched Khadi totes on DSP-2026-003',
        recordedById: procurementUserId,
        occurredAt: daysFromNow(-13),
      },
      {
        movementType: 'RECEIPT',
        itemType: 'FINISHED_PRODUCT',
        productId: prdPalm.id,
        locationId: locHub.id,
        quantityDelta: '40.000',
        referenceType: 'ProductionBatch',
        referenceId: batchTvl1.id,
        notes: 'Finished palm tray sets cleared QC',
        recordedById: procurementUserId,
        occurredAt: daysFromNow(-15),
      },
      {
        movementType: 'ISSUE',
        itemType: 'FINISHED_PRODUCT',
        productId: prdPalm.id,
        locationId: locHub.id,
        quantityDelta: '-40.000',
        referenceType: 'OrderDispatch',
        referenceId: dsp2.id,
        notes: 'Dispatched palm tray sets on DSP-2026-002',
        recordedById: procurementUserId,
        occurredAt: daysFromNow(-14),
      },
    ],
  });

  // 11. Quality Inspections
  await tx.qualityInspection.createMany({
    data: [
      {
        inspectionNumber: 'QI-TVL-01',
        productionBatchId: batchTvl1.id,
        inspectorId: qualityUserId,
        outcome: 'PASSED',
        inspectedQuantity: '40.000',
        rejectedQuantity: '0.000',
        inspectedAt: daysFromNow(-15),
        notes: 'All 40 tray sets passed moisture and weave tension checks.',
      },
      {
        inspectionNumber: 'QI-KRR-01',
        productionBatchId: batchKrr1.id,
        inspectorId: qualityUserId,
        outcome: 'PASSED',
        inspectedQuantity: '20.000',
        rejectedQuantity: '0.000',
        inspectedAt: daysFromNow(-14),
        notes: 'Stitching density and colorfastness verified.',
      },
      {
        inspectionNumber: 'QI-SLM-01',
        productionBatchId: batchSlm1.id,
        inspectorId: qualityUserId,
        outcome: 'REWORK',
        inspectedQuantity: '22.000',
        rejectedQuantity: '2.000',
        inspectedAt: daysFromNow(-2),
        notes: '2 baskets sent back for rim braiding tightening.',
      },
      {
        inspectionNumber: 'QI-MDR-01',
        productionBatchId: batchMdr1.id,
        inspectorId: qualityUserId,
        outcome: 'PENDING',
        inspectedQuantity: '12.000',
        rejectedQuantity: '0.000',
        inspectedAt: daysFromNow(-1),
        notes: 'Awaiting final weft uniformity sign-off before dispatch.',
      },
    ],
  });

  // 12. Artisans, Work Rates, Attendance, Assignments, Work Logs, Earnings, Payments
  const artMdr1 = await tx.artisan.create({
    data: {
      artisanCode: 'ART-MDR-01',
      fullName: 'Meenakshi Sundaram',
      clusterId: mdrCluster.id,
    },
  });
  const artMdr2 = await tx.artisan.create({
    data: {
      artisanCode: 'ART-MDR-02',
      fullName: 'Tamilselvi Murugan',
      clusterId: mdrCluster.id,
    },
  });
  const artKrr1 = await tx.artisan.create({
    data: {
      artisanCode: 'ART-KRR-01',
      fullName: 'Kavitha Selvam',
      clusterId: krrCluster.id,
    },
  });
  const artKrr2 = await tx.artisan.create({
    data: {
      artisanCode: 'ART-KRR-02',
      fullName: 'Muthulakshmi R',
      clusterId: krrCluster.id,
    },
  });
  const artSlm1 = await tx.artisan.create({
    data: {
      artisanCode: 'ART-SLM-01',
      fullName: 'Poongodi Arumugam',
      clusterId: slmCluster.id,
    },
  });
  const artTvl1 = await tx.artisan.create({
    data: {
      artisanCode: 'ART-TVL-01',
      fullName: 'Petchiammal S',
      clusterId: tvlCluster.id,
    },
  });

  const rateStole = await tx.workRate.create({
    data: {
      clusterId: mdrCluster.id,
      productId: prdStole.id,
      rateBasis: 'PER_UNIT',
      rateAmount: '180.0000',
      effectiveFrom: daysFromNow(-60),
    },
  });
  const rateBasket = await tx.workRate.create({
    data: {
      clusterId: slmCluster.id,
      productId: prdBasket.id,
      rateBasis: 'PER_UNIT',
      rateAmount: '150.0000',
      effectiveFrom: daysFromNow(-60),
    },
  });
  const rateTote = await tx.workRate.create({
    data: {
      clusterId: krrCluster.id,
      productId: prdTote.id,
      rateBasis: 'PER_UNIT',
      rateAmount: '120.0000',
      effectiveFrom: daysFromNow(-60),
    },
  });
  const rateMat = await tx.workRate.create({
    data: {
      clusterId: krrCluster.id,
      productId: prdMat.id,
      rateBasis: 'PER_UNIT',
      rateAmount: '210.0000',
      effectiveFrom: daysFromNow(-60),
    },
  });
  const ratePalm = await tx.workRate.create({
    data: {
      clusterId: tvlCluster.id,
      productId: prdPalm.id,
      rateBasis: 'PER_UNIT',
      rateAmount: '110.0000',
      effectiveFrom: daysFromNow(-60),
    },
  });

  await tx.attendanceRecord.createMany({
    data: [
      {
        artisanId: artMdr1.id,
        clusterId: mdrCluster.id,
        attendanceDate: utcDateOnly(-2),
        status: 'PRESENT',
      },
      {
        artisanId: artMdr1.id,
        clusterId: mdrCluster.id,
        attendanceDate: utcDateOnly(-1),
        status: 'PRESENT',
      },
      {
        artisanId: artMdr2.id,
        clusterId: mdrCluster.id,
        attendanceDate: utcDateOnly(-1),
        status: 'HALF_DAY',
        notes: 'Morning warp setup shift',
      },
      {
        artisanId: artKrr1.id,
        clusterId: krrCluster.id,
        attendanceDate: utcDateOnly(-1),
        status: 'PRESENT',
      },
      {
        artisanId: artKrr2.id,
        clusterId: krrCluster.id,
        attendanceDate: utcDateOnly(-1),
        status: 'LEAVE',
        notes: 'Scheduled family leave',
      },
      {
        artisanId: artSlm1.id,
        clusterId: slmCluster.id,
        attendanceDate: utcDateOnly(-1),
        status: 'PRESENT',
      },
      {
        artisanId: artTvl1.id,
        clusterId: tvlCluster.id,
        attendanceDate: utcDateOnly(-1),
        status: 'PRESENT',
      },
    ],
  });

  const waMdr1 = await tx.workAssignment.create({
    data: {
      productionBatchId: batchMdr1.id,
      artisanId: artMdr1.id,
      assignedQuantity: '12.000',
      status: 'IN_PROGRESS',
      assignedAt: daysFromNow(-11),
    },
  });
  const waSlm1 = await tx.workAssignment.create({
    data: {
      productionBatchId: batchSlm1.id,
      artisanId: artSlm1.id,
      assignedQuantity: '22.000',
      status: 'IN_PROGRESS',
      assignedAt: daysFromNow(-8),
    },
  });
  const waKrr1 = await tx.workAssignment.create({
    data: {
      productionBatchId: batchKrr1.id,
      artisanId: artKrr1.id,
      assignedQuantity: '20.000',
      status: 'COMPLETED',
      assignedAt: daysFromNow(-19),
    },
  });
  const waKrr2 = await tx.workAssignment.create({
    data: {
      productionBatchId: batchKrr2.id,
      artisanId: artKrr2.id,
      assignedQuantity: '8.000',
      status: 'IN_PROGRESS',
      assignedAt: daysFromNow(-3),
    },
  });
  const waTvl1 = await tx.workAssignment.create({
    data: {
      productionBatchId: batchTvl1.id,
      artisanId: artTvl1.id,
      assignedQuantity: '40.000',
      status: 'COMPLETED',
      assignedAt: daysFromNow(-24),
    },
  });

  const wlMdr1 = await tx.workLog.create({
    data: {
      workAssignmentId: waMdr1.id,
      artisanId: artMdr1.id,
      productionBatchId: batchMdr1.id,
      workDate: daysFromNow(-2),
      quantityCompleted: '12.000',
      hoursWorked: '18.00',
      notes: '12 cotton stoles woven and hemmed.',
    },
  });
  const wlSlm1 = await tx.workLog.create({
    data: {
      workAssignmentId: waSlm1.id,
      artisanId: artSlm1.id,
      productionBatchId: batchSlm1.id,
      workDate: daysFromNow(-3),
      quantityCompleted: '10.000',
      hoursWorked: '14.50',
      notes: 'Completed initial 10 storage baskets.',
    },
  });
  const wlKrr1 = await tx.workLog.create({
    data: {
      workAssignmentId: waKrr1.id,
      artisanId: artKrr1.id,
      productionBatchId: batchKrr1.id,
      workDate: daysFromNow(-14),
      quantityCompleted: '20.000',
      hoursWorked: '22.00',
      notes: 'All 20 indigo Khadi totes stitched and pressed.',
    },
  });
  const wlKrr2 = await tx.workLog.create({
    data: {
      workAssignmentId: waKrr2.id,
      artisanId: artKrr2.id,
      productionBatchId: batchKrr2.id,
      workDate: daysFromNow(-2),
      quantityCompleted: '8.000',
      hoursWorked: '11.00',
      notes: 'First 8 floor mats completed prior to fiber hold.',
    },
  });
  const wlTvl1 = await tx.workLog.create({
    data: {
      workAssignmentId: waTvl1.id,
      artisanId: artTvl1.id,
      productionBatchId: batchTvl1.id,
      workDate: daysFromNow(-15),
      quantityCompleted: '40.000',
      hoursWorked: '32.00',
      notes: 'Completed 40 palm-leaf serving tray sets.',
    },
  });

  const payTvl = await tx.paymentRecord.create({
    data: {
      paymentReference: 'PAY-2026-001',
      artisanId: artTvl1.id,
      totalAmount: '4400.00',
      status: 'PROCESSED',
      paidAt: daysFromNow(-12),
      recordedById: accountsUserId,
      notes: 'NEFT weekly settlement for Tirunelveli tray batch.',
    },
  });
  const payKrr1 = await tx.paymentRecord.create({
    data: {
      paymentReference: 'PAY-2026-002',
      artisanId: artKrr1.id,
      totalAmount: '2400.00',
      status: 'PROCESSED',
      paidAt: daysFromNow(-10),
      recordedById: accountsUserId,
      notes: 'Settled Khadi tote stitching batch.',
    },
  });
  const payKrr2 = await tx.paymentRecord.create({
    data: {
      paymentReference: 'PAY-2026-003',
      artisanId: artKrr2.id,
      totalAmount: '1680.00',
      status: 'PENDING',
      recordedById: accountsUserId,
      notes: 'Queued for Friday bank payout run.',
    },
  });

  await tx.artisanEarning.createMany({
    data: [
      {
        artisanId: artTvl1.id,
        workLogId: wlTvl1.id,
        workRateId: ratePalm.id,
        appliedRateAmount: '110.0000',
        quantityOrUnits: '40.000',
        grossAmount: '4400.00',
        status: 'PAID',
        earnedDate: daysFromNow(-15),
        paymentId: payTvl.id,
      },
      {
        artisanId: artKrr1.id,
        workLogId: wlKrr1.id,
        workRateId: rateTote.id,
        appliedRateAmount: '120.0000',
        quantityOrUnits: '20.000',
        grossAmount: '2400.00',
        status: 'PAID',
        earnedDate: daysFromNow(-14),
        paymentId: payKrr1.id,
      },
      {
        artisanId: artKrr2.id,
        workLogId: wlKrr2.id,
        workRateId: rateMat.id,
        appliedRateAmount: '210.0000',
        quantityOrUnits: '8.000',
        grossAmount: '1680.00',
        status: 'APPROVED',
        earnedDate: daysFromNow(-2),
        paymentId: payKrr2.id,
      },
      {
        artisanId: artMdr1.id,
        workLogId: wlMdr1.id,
        workRateId: rateStole.id,
        appliedRateAmount: '180.0000',
        quantityOrUnits: '12.000',
        grossAmount: '2160.00',
        status: 'PENDING',
        earnedDate: daysFromNow(-2),
      },
      {
        artisanId: artSlm1.id,
        workLogId: wlSlm1.id,
        workRateId: rateBasket.id,
        appliedRateAmount: '150.0000',
        quantityOrUnits: '10.000',
        grossAmount: '1500.00',
        status: 'PENDING',
        earnedDate: daysFromNow(-3),
      },
    ],
  });

  // 13. Notifications & Audit Trail
  if (adminUserId) {
    await tx.notification.createMany({
      data: [
        {
          userId: adminUserId,
          kind: 'INVENTORY_ALERT',
          title: 'Low stock alert: 3 raw materials below threshold',
          message:
            'RM-YARN-01 (18/50 KG), RM-DYE-01 (6.5/20 L), and RM-FIBER-01 (14/40 KG) require replenishment.',
          entityType: 'RawMaterial',
          entityId: rmYarn.id,
        },
        {
          userId: adminUserId,
          kind: 'ORDER_OVERDUE',
          title: 'Overdue sales order: SO-2026-001',
          message:
            'South Craft Retail Co. order SO-2026-001 has passed its due date while waiting on final weft QC.',
          entityType: 'SalesOrder',
          entityId: so1.id,
        },
        {
          userId: adminUserId,
          kind: 'QUALITY_PENDING',
          title: 'Pending quality sign-off: QI-MDR-01',
          message:
            'Madurai Weaving Cluster batch BATCH-MDR-01 (12 units) is queued for inspection.',
          entityType: 'QualityInspection',
          entityId: batchMdr1.id,
        },
      ],
    });
  }

  await tx.auditLog.createMany({
    data: [
      {
        actorId: adminUserId,
        entityType: 'SalesOrder',
        entityId: so1.id,
        action: 'CREATE',
        changes: { orderNumber: 'SO-2026-001', totalAmount: '17000.00' },
        occurredAt: daysFromNow(-18),
      },
      {
        actorId: procurementUserId,
        entityType: 'GoodsReceipt',
        entityId: grn1.id,
        action: 'CREATE',
        changes: { receiptNumber: 'GRN-2026-001', poNumber: 'PO-2026-001' },
        occurredAt: daysFromNow(-10),
      },
      {
        actorId: accountsUserId,
        entityType: 'PaymentRecord',
        entityId: payTvl.id,
        action: 'STATUS_CHANGE',
        changes: { paymentReference: 'PAY-2026-001', status: 'PROCESSED', amount: '4400.00' },
        occurredAt: daysFromNow(-12),
      },
    ],
  });
}

async function main() {
  const prisma = new PrismaClient();
  try {
    for (const code of ROLE_CODES) {
      await prisma.role.upsert({
        where: { code },
        update: {},
        create: { code, name: code },
      });
    }

    let firstAdmin = await prisma.user.findFirst({
      where: { role: { code: 'MANAGEMENT' } },
      orderBy: { createdAt: 'asc' },
    });

    const userCount = await prisma.user.count();
    if (userCount === 0) {
      const adminEmail = (process.env.INITIAL_ADMIN_EMAIL ?? 'admin@kottravai.com')
        .trim()
        .toLowerCase();
      const adminPassword = process.env.INITIAL_ADMIN_PASSWORD?.trim();

      if (adminPassword && adminPassword.length >= 8) {
        const managementRole = await prisma.role.findUniqueOrThrow({
          where: { code: 'MANAGEMENT' },
        });
        firstAdmin = await prisma.user.create({
          data: {
            email: adminEmail,
            fullName: 'Kottravai Administrator',
            passwordHash: hashPasswordSync(adminPassword),
            isActive: true,
            roleId: managementRole.id,
            clusterId: null,
          },
        });
        process.stdout.write(
          `[seed] Roles ensured and initial MANAGEMENT user created: ${adminEmail}\n`,
        );
      } else {
        process.stdout.write(
          '[seed] Roles ensured. Skipping initial admin creation: set INITIAL_ADMIN_PASSWORD (>= 8 chars) to bootstrap an admin user.\n',
        );
      }
    } else {
      process.stdout.write(
        `[seed] Roles ensured (${String(ROLE_CODES.length)}); ${String(userCount)} user(s) already exist.\n`,
      );
    }

    const [clusterCount, salesOrderCount, customerCount] = await Promise.all([
      prisma.artisanCluster.count(),
      prisma.salesOrder.count(),
      prisma.customer.count(),
    ]);

    if (clusterCount === 0 && salesOrderCount === 0 && customerCount === 0) {
      await prisma.$transaction(
        async (tx) => {
          await seedEnterpriseDemoData(tx, firstAdmin?.id ?? null);
        },
        { timeout: 30000 },
      );
      process.stdout.write('[seed] Enterprise sample dataset populated across all ERP modules.\n');
    } else {
      process.stdout.write(
        `[seed] Enterprise data already present (${String(clusterCount)} clusters, ${String(salesOrderCount)} orders); skipping sample seed.\n`,
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

const isEntrypoint =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  main().catch((err) => {
    process.stderr.write(`[seed] Failed: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
}
