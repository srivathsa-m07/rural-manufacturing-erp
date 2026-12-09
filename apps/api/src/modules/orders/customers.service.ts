import type { Prisma } from '@prisma/client';
import { recordAuditLog } from '../../lib/audit.js';
import { NotFoundError } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import type { PaginationParams } from '../../lib/http.js';

export interface CreateCustomerInput {
  code: string;
  name: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
}

export interface UpdateCustomerInput {
  name?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  isActive?: boolean;
}

export async function listCustomers(
  pagination: PaginationParams,
  filters: { search?: string; isActive?: boolean },
) {
  const where: Prisma.CustomerWhereInput = {
    ...(filters.isActive !== undefined ? { isActive: filters.isActive } : {}),
    ...(filters.search
      ? {
          OR: [
            { name: { contains: filters.search, mode: 'insensitive' } },
            { code: { contains: filters.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.customer.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.customer.count({ where }),
  ]);

  return { items, total };
}

export async function getCustomerById(id: string) {
  const customer = await prisma.customer.findUnique({ where: { id } });
  if (!customer) {
    throw new NotFoundError('Customer not found.');
  }
  return customer;
}

export async function createCustomer(input: CreateCustomerInput, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.create({
      data: {
        code: input.code,
        name: input.name,
        contactName: input.contactName ?? null,
        phone: input.phone ?? null,
        email: input.email ?? null,
        address: input.address ?? null,
      },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'Customer',
      entityId: customer.id,
      action: 'CREATE',
      changes: { code: customer.code, name: customer.name },
    });

    return customer;
  });
}

export async function updateCustomer(id: string, input: UpdateCustomerInput, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.customer.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Customer not found.');
    }

    const updated = await tx.customer.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.contactName !== undefined ? { contactName: input.contactName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'Customer',
      entityId: updated.id,
      action: 'UPDATE',
      changes: input as Prisma.InputJsonValue,
    });

    return updated;
  });
}
