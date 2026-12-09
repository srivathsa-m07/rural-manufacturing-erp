# Kottravai Rural Manufacturing ERP (CS-05)

Modular-monolith monorepo foundation for the **Rural Manufacturing ERP** product.

## Tech Stack

- **Monorepo:** `pnpm` workspaces
- **Frontend (`apps/web`):** React + TypeScript + Vite
- **Backend (`apps/api`):** Node.js + TypeScript + Express (REST)
- **Database & ORM:** PostgreSQL + Prisma
- **Shared Contracts (`packages/shared`):** Shared TypeScript types and API route contracts

## Repository Structure

```text
.
├── apps/
│   ├── api/            # Node.js + TypeScript modular-monolith REST backend
│   └── web/            # React + TypeScript + Vite frontend
├── packages/
│   └── shared/         # Shared DTOs, error contracts, and route constants
├── docs/
│   ├── api/            # REST API documentation
│   ├── architecture/   # Architecture notes and ADRs
│   └── requirements/   # Functional & problem statement documentation
├── infra/              # Infrastructure & deployment configs
└── .github/workflows/  # CI workflow
```

## Prerequisites (Windows)

- **Node.js:** `>= 22.0.0` (verified with `v24.13.0`)
- **pnpm:** `>= 10.0.0` (verified with `10.28.2`)
- **PostgreSQL:** Local or hosted PostgreSQL instance (needed once database queries/migrations are added)

Verify installed tools in PowerShell:

```powershell
node -v
pnpm -v
```

## Windows Setup

1. **Install all workspace dependencies:**

   ```powershell
   pnpm install
   ```

2. **Create local environment files from examples:**

   ```powershell
   Copy-Item apps\api\.env.example apps\api\.env
   Copy-Item apps\web\.env.example apps\web\.env
   ```

   Update `DATABASE_URL` in `apps\api\.env` with your PostgreSQL credentials if different from the default.

3. **Generate the Prisma client and build the shared package:**

   ```powershell
   pnpm db:generate
   pnpm build
   ```

## Running Locally (Windows PowerShell)

Start both frontend and backend together:

```powershell
pnpm dev
```

Or run each app in its own PowerShell terminal:

- **Backend API (`http://localhost:4000`):**

  ```powershell
  pnpm dev:api
  ```

- **Frontend Web (`http://localhost:5173`):**

  ```powershell
  pnpm dev:web
  ```

### Health Check

Once the backend is running, verify the health-check endpoint in PowerShell:

```powershell
Invoke-RestMethod http://localhost:4000/api/v1/health
```

It is also available at `http://localhost:4000/health`.

## Verification Scripts

```powershell
pnpm db:validate     # Validate Prisma schema
pnpm db:generate     # Generate Prisma Client
pnpm lint            # Run ESLint across the workspace
pnpm typecheck       # Run TypeScript strict type checks across all packages
pnpm format:check    # Check Prettier formatting
pnpm format          # Format files with Prettier
pnpm build           # Build @kottravai/shared, @kottravai/api, and @kottravai/web
```
