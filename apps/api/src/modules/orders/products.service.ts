import type { Prisma } from '@prisma/client';
import { recordAuditLog } from '../../lib/audit.js';
import { NotFoundError, type PaginationParams } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';

export interface CreateProductInput {
  sku: string;
  name: string;
  category?: string;
  unitOfMeasure: string;
  standardUnitPrice: Prisma.Decimal;
}

export interface UpdateProductInput {
  name?: string;
  category?: string;
  unitOfMeasure?: string;
  standardUnitPrice?: Prisma.Decimal;
  isActive?: boolean;
}

export async function listProducts(
  pagination: PaginationParams,
  filters: { search?: string; category?: string; isActive?: boolean },
) {
  const where: Prisma.ProductWhereInput = {
    ...(filters.isActive !== undefined ? { isActive: filters.isActive } : {}),
    ...(filters.category ? { category: filters.category } : {}),
    ...(filters.search
      ? {
          OR: [
            { name: { contains: filters.search, mode: 'insensitive' } },
            { sku: { contains: filters.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.product.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.product.count({ where }),
  ]);

  return { items, total };
}

export async function getProductById(id: string) {
  const product = await prisma.product.findUnique({ where: { id } });
  if (!product) {
    throw new NotFoundError('Product not found.');
  }
  return product;
}

export async function createProduct(input: CreateProductInput, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.create({
      data: {
        sku: input.sku,
        name: input.name,
        category: input.category ?? null,
        unitOfMeasure: input.unitOfMeasure,
        standardUnitPrice: input.standardUnitPrice,
      },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'Product',
      entityId: product.id,
      action: 'CREATE',
      changes: { sku: product.sku, name: product.name },
    });

    return product;
  });
}

export async function updateProduct(id: string, input: UpdateProductInput, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.product.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Product not found.');
    }

    const updated = await tx.product.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.unitOfMeasure !== undefined ? { unitOfMeasure: input.unitOfMeasure } : {}),
        ...(input.standardUnitPrice !== undefined
          ? { standardUnitPrice: input.standardUnitPrice }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });

    await recordAuditLog(tx, {
      actorId,
      entityType: 'Product',
      entityId: updated.id,
      action: 'UPDATE',
      changes: { name: updated.name, isActive: updated.isActive },
    });

    return updated;
  });
}
