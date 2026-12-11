import { randomBytes, scryptSync } from 'node:crypto';
import { existsSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { PrismaClient } from '@prisma/client';

const envPath = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envPath)) {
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

    const userCount = await prisma.user.count();
    if (userCount > 0) {
      process.stdout.write(
        `[seed] Roles ensured (${String(ROLE_CODES.length)}); ${String(userCount)} user(s) already exist.\n`,
      );
      return;
    }

    const adminEmail = (process.env.INITIAL_ADMIN_EMAIL ?? 'admin@kottravai.com')
      .trim()
      .toLowerCase();
    const adminPassword = process.env.INITIAL_ADMIN_PASSWORD?.trim();

    if (!adminPassword || adminPassword.length < 8) {
      process.stdout.write(
        '[seed] Roles ensured. Skipping initial admin creation: set INITIAL_ADMIN_PASSWORD (>= 8 chars) to bootstrap an admin user.\n',
      );
      return;
    }

    const managementRole = await prisma.role.findUniqueOrThrow({
      where: { code: 'MANAGEMENT' },
    });

    await prisma.user.create({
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
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  process.stderr.write(`[seed] Failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
