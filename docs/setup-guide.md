# Setup Guide (Windows & Docker)

1. **Prerequisites:** Node.js `>= 22`, pnpm `>= 10`, Docker Desktop (or local PostgreSQL 16+).
2. **Install dependencies:** `pnpm install`
3. **Start PostgreSQL:** `docker compose -f infra/docker-compose.yml up -d`
4. **Configure env files:**
   - `Copy-Item apps\api\.env.example apps\api\.env`
   - `Copy-Item apps\web\.env.example apps\web\.env`
5. **Run Prisma migrations:** `pnpm db:migrate`
6. **Start development servers:** `pnpm dev`
   - Backend API: `http://localhost:4000`
   - Frontend Web: `http://localhost:5173`
