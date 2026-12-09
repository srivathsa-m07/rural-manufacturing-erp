import { Prisma, type SalesOrderStatus } from '@prisma/client';
import { recordAuditLog } from '../../lib/audit.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  type PaginationParams,
} from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';

export const ALLOWED_SALES_ORDER_TRANSITIONS: Readonly<
  Record<SalesOrderStatus, readonly SalesOrderStatus[]>
> = {
  DRAFT: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['IN_PRODUCTION', 'CANCELLED'],
  IN_PRODUCTION: ['FULFILLED', 'CANCELLED'],
  FULFILLED: [],
  CANCELLED: [],
};

export interface SalesOrderItemInput {
  productId: string;
  quantity: Prisma.Decimal;
  unitPrice?: Prisma.Decimal;
}

export interface CreateSalesOrderInput {
  orderNumber: string;
  customerId: string;
  dueDate?: Date;
  notes?: string;
  items: SalesOrderItemInput[];
}

export async function listSalesOrders(
  pagination: PaginationParams,
  filters: { status?: SalesOrderStatus; customerId?: string },
) {
  const where: Prisma.SalesOrderWhereInput = {
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.customerId ? { customerId: filters.customerId } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.salesOrder.findMany({
      where,
      include: { customer: true, items: { include: { product: true } }, dispatches: true },
      skip: pagination.skip,
      take: pagination.take,
      orderBy: { orderDate: 'desc' },
    }),
    prisma.salesOrder.count({ where }),
  ]);

  return { items, total };
}

export async function getSalesOrderById(id: string) {
  const order = await prisma.salesOrder.findUnique({
    where: { id },
    include: { customer: true, items: { include: { product: true } }, dispatches: true },
  });
  if (!order) {
    throw new NotFoundError('Sales order not found.');
  }
  return order;
}

export async function createSalesOrder(input: CreateSalesOrderInput, actorId: string) {
  if (input.items.length === 0) {
    throw new BadRequestError('Sales order must contain at least one line item.');
  }

  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findUnique({ where: { id: input.customerId } });
    if (!customer || !customer.isActive) {
      throw new BadRequestError('Referenced customer does not exist or is inactive.');
    }

    const productIds = [...new Set(input.items.map((i) => i.productId))];
    const products = await tx.product.findMany({
      where: { id: { in: productIds }, isActive: true },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    let totalAmount = new Prisma.Decimal(0);
    const resolvedItems = input.items.map((item) => {
      const product = productMap.get(item.productId);
      if (!product) {
        throw new BadRequestError(`Product "${item.productId}" does not exist or is inactive.`);
      }
      const unitPrice = item.unitPrice ?? product.standardUnitPrice;
      const lineTotal = item.quantity.mul(unitPrice).toDecimalPlaces(2);
      totalAmount = totalAmount.add(lineTotal);
      return {
        productId: item.productId,
        quantity: item.quantity,
        unitPrice,
        lineTotal,
      };
    });

    const order = await tx.salesOrder.create({
      data: {
        orderNumber: input.orderNumber,
        customerId: input.customerId,
        dueDate: input.dueDate ?? null,
        notes: input.notes ?? null,
        totalAmount,
        items: { create: resolvedItems },
      },
      include: { customer: true, items: { include: { product: true } }, dispatches: true },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'SalesOrder',
      entityId: order.id,
      action: 'CREATE',
      changes: { orderNumber: order.orderNumber, totalAmount: order.totalAmount.toString() },
    });

    return order;
  });
}

export async function transitionSalesOrderStatus(
  id: string,
  nextStatus: SalesOrderStatus,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.salesOrder.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Sales order not found.');
    }

    const allowed = ALLOWED_SALES_ORDER_TRANSITIONS[existing.status];
    if (!allowed.includes(nextStatus)) {
      throw new ConflictError(
        `Cannot transition sales order from ${existing.status} to ${nextStatus}.`,
        'INVALID_STATUS_TRANSITION',
      );
    }

    const updated = await tx.salesOrder.update({
      where: { id },
      data: { status: nextStatus },
      include: { customer: true, items: { include: { product: true } }, dispatches: true },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'SalesOrder',
      entityId: updated.id,
      action: 'STATUS_CHANGE',
      changes: { from: existing.status, to: nextStatus },
    });

    return updated;
  });
}

export async function updateSalesOrder(
  id: string,
  input: { dueDate?: Date; notes?: string },
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.salesOrder.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Sales order not found.');
    }
    if (existing.status !== 'DRAFT') {
      throw new ConflictError(
        `Only DRAFT sales orders can be edited (current status: ${existing.status}).`,
        'ORDER_NOT_EDITABLE',
      );
    }

    const updated = await tx.salesOrder.update({
      where: { id },
      data: {
        ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
      include: { customer: true, items: { include: { product: true } }, dispatches: true },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'SalesOrder',
      entityId: updated.id,
      action: 'UPDATE',
      changes: { dueDate: input.dueDate, notes: input.notes },
    });

    return updated;
  });
}

export async function createOrderDispatch(
  salesOrderId: string,
  input: {
    dispatchNumber: string;
    quantityDispatched: Prisma.Decimal;
    carrier?: string;
    trackingNumber?: string;
    notes?: string;
    markOrderDispatched?: boolean;
  },
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.salesOrder.findUnique({
      where: { id: salesOrderId },
      include: { items: true, dispatches: true },
    });
    if (!order) {
      throw new NotFoundError('Sales order not found.');
    }
    if (order.status !== 'CONFIRMED' && order.status !== 'IN_PRODUCTION') {
      throw new ConflictError(
        `Order must be CONFIRMED or IN_PRODUCTION to record a dispatch (current: ${order.status}).`,
        'INVALID_STATUS_TRANSITION',
      );
    }

    const dispatch = await tx.orderDispatch.create({
      data: {
        salesOrderId,
        dispatchNumber: input.dispatchNumber,
        quantityDispatched: input.quantityDispatched,
        ...(input.carrier ? { carrier: input.carrier } : {}),
        ...(input.trackingNumber ? { trackingNumber: input.trackingNumber } : {}),
        ...(input.notes ? { notes: input.notes } : {}),
        status: 'DISPATCHED',
      },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'OrderDispatch',
      entityId: dispatch.id,
      action: 'CREATE',
      changes: { salesOrderId, dispatchNumber: input.dispatchNumber },
    });

    return dispatch;
  });
}

export async function markDispatchDelivered(
  salesOrderId: string,
  dispatchId: string,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const dispatch = await tx.orderDispatch.findUnique({ where: { id: dispatchId } });
    if (!dispatch || dispatch.salesOrderId !== salesOrderId) {
      throw new NotFoundError('Order dispatch not found.');
    }
    if (dispatch.status === 'DELIVERED') {
      throw new ConflictError('Dispatch is already marked DELIVERED.', 'ALREADY_DELIVERED');
    }

    const updatedDispatch = await tx.orderDispatch.update({
      where: { id: dispatchId },
      data: { status: 'DELIVERED', deliveredDate: new Date() },
    });

    await tx.salesOrder.update({
      where: { id: salesOrderId },
      data: { status: 'FULFILLED' },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'OrderDispatch',
      entityId: dispatchId,
      action: 'STATUS_CHANGE',
      changes: { salesOrderId, status: 'DELIVERED' },
    });

    return updatedDispatch;
  });
}
