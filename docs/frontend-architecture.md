# Frontend Architecture (`apps/web`)

- **API Client (`src/api/client.ts`):** Centralised `apiRequest<T>` with automatic `Bearer` token attachment, single-flight refresh-token rotation on `401`, and typed `ApiClientError` parsing.
- **Auth State (`src/auth/AuthContext.tsx`):** Stores access and refresh tokens in React state (never `localStorage`), exposes `login`, `logout`, and `hasPermission`.
- **Layout & Navigation (`src/layout/AppShell.tsx`):** Permission-aware sidebar navigation and responsive mobile/desktop layout.
- **UI Components (`src/components/ui/`):** Reusable `DataTable`, `StatusBadge`, and `AlertBanner`.
- **Modules (`src/pages/`):** `LoginPage`, `DashboardPage`, `OrdersPage`, `ProcurementInventoryPage`, `ProductionPage`, `QualityPage`, `ArtisansPaymentsPage`.
