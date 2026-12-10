import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../../lib/prisma.js';
import { PERMISSIONS } from '../../auth/permissions.js';
import * as salesOrdersService from '../../orders/sales-orders.service.js';
import { resolveAiClusterScope } from '../safety/permission-guard.js';
import { sanitizeUntrustedText, type ErpToolDefinition } from './tool-registry.js';

const SALES_ORDER_STATUSES = [
  'DRAFT',
  'CONFIRMED',
  'IN_PRODUCTION',
  'FULFILLED',
  'CANCELLED',
] as const;

const orderSummarySchema = z.object({
  status: z.enum(SALES_ORDER_STATUSES).optional(),
  customerQuery: z.string().trim().min(1).max(100).optional(),
  limit: z.number().int().min(1).max(20).optional(),
});

const orderDetailsSchema = z.object({
  orderId: z.string().trim().min(1).max(100).optional(),
  orderNumber: z.string().trim().min(1).max(100).optional(),
});

const orderRisksSchema = z.object({
  daysAhead: z.number().int().min(0).max(90).optional(),
});

export const getOrderSummaryTool: ErpToolDefinition<typeof orderSummarySchema> = {
  name: 'get_order_summary',
  description:
    'Retrieve sales order counts by status and list recent or filtered sales orders with customer names, amounts, due dates, and dispatch counts.',
  module: 'orders',
  requiredPermissions: [PERMISSIONS.ORDERS_READ],
  clusterScoped: false,
  inputSchema: orderSummarySchema,
  async execute(input, principal) {
    const retrievedAt = new Date().toISOString();
    const limit = input.limit ?? 10;
    const scope = resolveAiClusterScope(principal);

    const statusGroups = await prisma.salesOrder.groupBy({
      by: ['status'],
      _count: { _all: true },
      _sum: { totalAmount: true },
    });

    const where: Prisma.SalesOrderWhereInput = {
      ...(input.status ? { status: input.status } : {}),
      ...(input.customerQuery
        ? {
            customer: {
              name: { contains: input.customerQuery, mode: 'insensitive' },
            },
          }
        : {}),
    };

    const [orders, totalMatching] = input.customerQuery
      ? await Promise.all([
          prisma.salesOrder.findMany({
            where,
            include: { customer: true, items: { include: { product: true } }, dispatches: true },
            take: limit,
            orderBy: { orderDate: 'desc' },
          }),
          prisma.salesOrder.count({ where }),
        ])
      : await salesOrdersService
          .listSalesOrders(
            { page: 1, pageSize: limit, skip: 0, take: limit },
            { ...(input.status ? { status: input.status } : {}) },
          )
          .then((r) => [r.items, r.total] as const);

    const totalOrders = statusGroups.reduce((sum, g) => sum + g._count._all, 0);
    const calculatedMetrics = statusGroups.map(
      (g) =>
        `${g.status}: ${String(g._count._all)} order(s), INR ${(g._sum.totalAmount ?? new Prisma.Decimal(0)).toString()}`,
    );

    const serializedOrders = orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      status: o.status,
      customerName: o.customer.name,
      totalAmount: o.totalAmount.toString(),
      orderDate: o.orderDate.toISOString(),
      dueDate: o.dueDate ? o.dueDate.toISOString() : null,
      itemCount: o.items.length,
      dispatchCount: o.dispatches.length,
    }));

    const verifiedFacts = serializedOrders.map(
      (o) =>
        `Order ${o.orderNumber} (${o.customerName}): ${o.status}, INR ${o.totalAmount}, dispatches=${String(o.dispatchCount)}${o.dueDate ? `, due=${o.dueDate.slice(0, 10)}` : ''}`,
    );

    const missingInformation =
      scope.mode !== 'ALL'
        ? [
            'Note: SalesOrder records are organization-wide in the current schema and are not filtered by artisan cluster.',
          ]
        : [];

    return {
      summary: `Found ${String(totalOrders)} total sales order(s) (${String(totalMatching)} matching filter).`,
      data: {
        totalOrders,
        totalMatching,
        byStatus: statusGroups.map((g) => ({
          status: g.status,
          count: g._count._all,
          totalAmount: (g._sum.totalAmount ?? new Prisma.Decimal(0)).toString(),
        })),
        orders: serializedOrders,
      },
      verifiedFacts,
      calculatedMetrics,
      sources: [
        {
          entityType: 'SalesOrder',
          label: 'Sales orders & status breakdown',
          module: 'orders',
          retrievedAt,
        },
      ],
      missingInformation,
      retrievedAt,
    };
  },
};

export const getOrderDetailsTool: ErpToolDefinition<typeof orderDetailsSchema> = {
  name: 'get_order_details',
  description:
    'Retrieve detailed line items, customer details, and dispatch/delivery tracking for a specific sales order by orderId or orderNumber.',
  module: 'orders',
  requiredPermissions: [PERMISSIONS.ORDERS_READ],
  clusterScoped: false,
  inputSchema: orderDetailsSchema,
  async execute(input) {
    const retrievedAt = new Date().toISOString();
    if (!input.orderId && !input.orderNumber) {
      return {
        summary: 'Please provide an orderNumber or orderId to look up sales order details.',
        data: { found: false },
        verifiedFacts: [],
        calculatedMetrics: [],
        sources: [],
        missingInformation: ['An orderNumber or orderId is required.'],
        retrievedAt,
      };
    }

    let targetId = input.orderId;
    if (!targetId && input.orderNumber) {
      const match = await prisma.salesOrder.findFirst({
        where: { orderNumber: { equals: input.orderNumber, mode: 'insensitive' } },
        select: { id: true },
      });
      targetId = match?.id;
    }

    if (!targetId) {
      return {
        summary: `No sales order found matching "${input.orderNumber ?? input.orderId ?? ''}".`,
        data: { found: false },
        verifiedFacts: [],
        calculatedMetrics: [],
        sources: [],
        missingInformation: [
          `Sales order "${input.orderNumber ?? input.orderId ?? ''}" was not found.`,
        ],
        retrievedAt,
      };
    }

    const order = await salesOrdersService.getSalesOrderById(targetId);
    const items = order.items.map((item) => ({
      productSku: item.product.sku,
      productName: item.product.name,
      unitOfMeasure: item.product.unitOfMeasure,
      quantity: item.quantity.toString(),
      unitPrice: item.unitPrice.toString(),
      lineTotal: item.lineTotal.toString(),
    }));
    const dispatches = order.dispatches.map((d) => ({
      dispatchNumber: d.dispatchNumber,
      status: d.status,
      quantityDispatched: d.quantityDispatched.toString(),
      carrier: d.carrier,
      trackingNumber: d.trackingNumber,
      dispatchedDate: d.dispatchedDate.toISOString(),
      deliveredDate: d.deliveredDate ? d.deliveredDate.toISOString() : null,
    }));

    return {
      summary: `Sales order ${order.orderNumber} for ${order.customer.name} is ${order.status} (total INR ${order.totalAmount.toString()}, ${String(items.length)} item(s), ${String(dispatches.length)} dispatch(es)).`,
      data: {
        found: true,
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          customer: { code: order.customer.code, name: order.customer.name },
          orderDate: order.orderDate.toISOString(),
          dueDate: order.dueDate ? order.dueDate.toISOString() : null,
          totalAmount: order.totalAmount.toString(),
          notes: sanitizeUntrustedText(order.notes),
          items,
          dispatches,
        },
      },
      verifiedFacts: [
        `Order ${order.orderNumber} (${order.customer.name}): status=${order.status}, total=INR ${order.totalAmount.toString()}`,
        ...items.map(
          (it) =>
            `Line ${it.productSku} (${it.productName}): ${it.quantity} ${it.unitOfMeasure} @ INR ${it.unitPrice} = INR ${it.lineTotal}`,
        ),
        ...dispatches.map(
          (d) =>
            `Dispatch ${d.dispatchNumber}: ${d.status}, qty=${d.quantityDispatched}${d.carrier ? `, carrier=${d.carrier}` : ''}`,
        ),
      ],
      calculatedMetrics: [
        `Line items: ${String(items.length)}`,
        `Dispatches: ${String(dispatches.length)}`,
      ],
      sources: [
        {
          entityType: 'SalesOrder',
          entityId: order.id,
          label: `Sales Order ${order.orderNumber}`,
          module: 'orders',
          retrievedAt,
        },
      ],
      missingInformation: [],
      retrievedAt,
    };
  },
};

export const getOrderRisksTool: ErpToolDefinition<typeof orderRisksSchema> = {
  name: 'get_order_risks',
  description:
    'Identify open sales orders that are overdue, due soon, or confirmed/in-production without full dispatch.',
  module: 'orders',
  requiredPermissions: [PERMISSIONS.ORDERS_READ],
  clusterScoped: false,
  inputSchema: orderRisksSchema,
  async execute(input) {
    const retrievedAt = new Date().toISOString();
    const now = new Date();
    const daysAhead = input.daysAhead ?? 7;
    const soonCutoff = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);

    const openOrders = await prisma.salesOrder.findMany({
      where: { status: { in: ['DRAFT', 'CONFIRMED', 'IN_PRODUCTION'] } },
      include: { customer: true, items: true, dispatches: true },
      orderBy: [{ dueDate: 'asc' }, { orderDate: 'asc' }],
      take: 50,
    });

    const overdue: Array<{
      orderNumber: string;
      customerName: string;
      dueDate: string;
      status: string;
    }> = [];
    const dueSoon: Array<{
      orderNumber: string;
      customerName: string;
      dueDate: string;
      status: string;
    }> = [];
    const undispatched: Array<{ orderNumber: string; customerName: string; status: string }> = [];

    for (const order of openOrders) {
      if (order.dueDate) {
        if (order.dueDate < now) {
          overdue.push({
            orderNumber: order.orderNumber,
            customerName: order.customer.name,
            dueDate: order.dueDate.toISOString(),
            status: order.status,
          });
        } else if (order.dueDate <= soonCutoff) {
          dueSoon.push({
            orderNumber: order.orderNumber,
            customerName: order.customer.name,
            dueDate: order.dueDate.toISOString(),
            status: order.status,
          });
        }
      }

      if (
        (order.status === 'CONFIRMED' || order.status === 'IN_PRODUCTION') &&
        order.dispatches.length === 0
      ) {
        undispatched.push({
          orderNumber: order.orderNumber,
          customerName: order.customer.name,
          status: order.status,
        });
      }
    }

    const ordersWithoutDueDate = openOrders.filter((o) => !o.dueDate).length;
    const missingInformation =
      ordersWithoutDueDate > 0
        ? [`${String(ordersWithoutDueDate)} open sales order(s) have no recorded dueDate.`]
        : [];

    return {
      summary: `Reviewed ${String(openOrders.length)} open order(s): ${String(overdue.length)} overdue, ${String(dueSoon.length)} due within ${String(daysAhead)} day(s), and ${String(undispatched.length)} confirmed/in-production without any dispatch.`,
      data: {
        openOrderCount: openOrders.length,
        overdue,
        dueSoon,
        undispatched,
        ordersWithoutDueDate,
      },
      verifiedFacts: [
        ...overdue.map(
          (o) =>
            `OVERDUE: ${o.orderNumber} (${o.customerName}), due ${o.dueDate.slice(0, 10)}, status=${o.status}`,
        ),
        ...dueSoon.map(
          (o) =>
            `DUE SOON: ${o.orderNumber} (${o.customerName}), due ${o.dueDate.slice(0, 10)}, status=${o.status}`,
        ),
      ],
      calculatedMetrics: [
        `Open orders reviewed: ${String(openOrders.length)}`,
        `Overdue orders: ${String(overdue.length)}`,
        `Due within ${String(daysAhead)} days: ${String(dueSoon.length)}`,
        `Confirmed/in-production without dispatch: ${String(undispatched.length)}`,
      ],
      sources: [
        {
          entityType: 'SalesOrder',
          label: 'Open sales order due dates and dispatches',
          module: 'orders',
          retrievedAt,
        },
      ],
      missingInformation,
      retrievedAt,
    };
  },
};

export const ordersTools = [getOrderSummaryTool, getOrderDetailsTool, getOrderRisksTool];
