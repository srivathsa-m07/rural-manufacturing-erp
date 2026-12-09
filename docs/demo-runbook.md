# Live Demonstration Runbook

1. **Start Infrastructure:**
   - Start Docker Desktop, then run `docker compose -f infra/docker-compose.yml up -d`.
   - Run `pnpm db:migrate` and `pnpm dev`.
2. **Authentication & RBAC:**
   - Open `http://localhost:5173`, sign in, and show permission-aware sidebar navigation.
3. **Orders & Procurement:**
   - Create a Customer, Product, and Sales Order (`OrdersPage`), then confirm the order.
   - Create a Supplier, Purchase Order, and record a Goods Receipt (`ProcurementInventoryPage`) → show derived stock update.
4. **Production & Quality:**
   - Create a Production Plan, Batch, issue raw material to the batch, assign work, and record a Work Log (`ProductionPage`).
   - Record a Quality Inspection linked to the batch (`QualityPage`).
5. **Artisans, Earnings & Payments:**
   - Register an Artisan, record Attendance, create a Work Rate, calculate Earning, and record Payment (`ArtisansPaymentsPage`).
6. **Dashboard & AI Assistant:**
   - View real-time `DashboardPage` summaries and ask the read-only `AssistantPage` _"Which orders are still pending?"_.
