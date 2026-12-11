# Kottravai Rural Manufacturing ERP — Enterprise Gap Analysis & Product Upgrade Plan

This review evaluates the repository from an **enterprise product lead and Kottravai founder** perspective, separating existing functionality from gaps identified across the frontend, backend read surfaces, analytics, and operational workflows.

---

## 1. Executive Gaps Found in the Baseline Application

### A. Brand Experience, Navigation & Shell

1. **No Public Landing Page (`apps/web/src/App.tsx`, `LoginPage.tsx`):** Unauthenticated visitors were sent directly to a bare sign-in form with zero product context, cluster capabilities overview, AI copilot introduction, or security posture summary.
2. **No Global Footer or Mobile Navigation Drawer (`AppShell.tsx`, `styles.css`):** Neither the public entry flow nor the authenticated ERP shell provided a footer, active environment/cluster scope strip, or responsive drawer navigation for tablets/phones.
3. **Non-Actionable Global Search (`AppShell.tsx`, `search.routes.ts`):** Search only printed `"Found N matching record(s)"` without a clickable results popover, and lacked coverage for Purchase Orders, Raw Materials, and Production Batches.
4. **Incomplete Notification Breakdown (`AppShell.tsx`):** The alert popover displayed individual notifications without surfacing `/api/v1/notifications/summary` alert buckets (draft orders, draft POs, pending QC, pending earnings) or a **Mark All Read** action.

### B. Operational Usability & Missing Entity Lookups (Raw ID Friction)

Every major business page previously required operators to manually copy/paste raw database CUID strings instead of selecting readable records:

1. **Orders (`OrdersPage.tsx`):** Required raw `Customer ID` and `Product ID` inputs; lacked multi-line items, due dates, notes, customer contact details, product category, printable order slips, and contained a duplicated `selectedOrder` detail card.
2. **Procurement & Stock (`ProcurementInventoryPage.tsx`):** Lacked **Create Purchase Order**, **Create Raw Material**, and **Stock Adjustment / Transfer** UI forms despite backend routes existing (`POST /purchase-orders`, `POST /inventory/raw-materials`, `POST /inventory/movements`, `POST /inventory/transfer`); Goods Receipt required raw `Purchase Order ID`, `Location ID`, and `PO Item ID` strings; Stock table displayed raw IDs instead of SKUs, item names, location names, and low-stock indicators.
3. **Production (`ProductionPage.tsx`):** Required raw `Plan ID`, `Product ID`, `Batch ID`, `Raw Material ID`, `Location ID`, `Artisan ID`, and `Assignment ID` inputs; Work Assignments & Work Logs tabs fell back to rendering the Plans table because read endpoints (`GET /assignments`, `GET /work-logs`) did not exist yet; lacked plan/batch status transitions.
4. **BOM & Planning (`BomPage.tsx`):** Required raw `Product ID` and `Raw Material ID` text inputs; lacked per-unit BOM material cost rollup vs. selling price margin visibility.
5. **Quality Control (`QualityPage.tsx`):** Required raw `Batch ID`, used `window.prompt()` for corrective actions, and omitted batch pass/rejection yield KPIs.
6. **Artisans & Payments (`ArtisansPaymentsPage.tsx`):** Required raw `Cluster ID`, `Artisan ID`, `Work Rate ID`, and comma-separated `Earning IDs`; Attendance, Work Rates, Earnings, and Payments tabs had no read tables or endpoints (`GET /attendance`, `GET /work-rates`, `GET /earnings`, `GET /payments`) and only rendered the Artisan list; lacked earning approval & pending payout settlement actions.
7. **Governance & Audit Logs (`OrgPage.tsx`, `org.routes.ts`):** Audit logs omitted actor user relations and mapped `occurredAt`/`actor` inconsistently, causing `"Invalid Date"` and `"System"` labels on entries.

### C. Missing Founder / Kottravai Owner Analytics & Action Workflows

1. **Minimal Dashboard (`DashboardPage.tsx`):** Displayed raw counts and 3 plain numeric strings without executive KPIs (fulfillment rate, quality pass yield, production progress, paid vs. unpaid payroll), visual charts/progress bars, overdue order/PO risk queues, reorder shortfall alerts, or deep-links into action screens and Kottravai AI.
2. **Data Export & Printing:** No CSV export controls across business tables and no printable dispatch/order slip or payout summary styling.

---

## 2. Target Enterprise Upgrade Implemented

### Backend Enhancements (Strictly RBAC & Fail-Closed Cluster Scoped)

- `GET /api/v1/dashboard/analytics` (`dashboard.service.ts`, `dashboard.routes.ts`): Permission-gated, cluster-scoped executive metrics (order fulfillment & overdue queue, PO risks, top stock shortfalls, cluster production progress, first-pass quality yield, workforce attendance & unpaid/paid payroll totals).
- `GET /api/v1/production/assignments`, `GET /api/v1/production/work-logs`, `PATCH /api/v1/production/plans/:id/status`, enriched batches with product & cluster (`production.service.ts`, `production.routes.ts`).
- `GET /api/v1/artisans/attendance`, `GET /api/v1/artisans/work-rates`, `GET /api/v1/artisans/earnings`, `GET /api/v1/artisans/payments`, `PATCH /api/v1/artisans/payments/:id/process` (`artisans.service.ts`, `artisans.routes.ts`).
- Expanded `/api/v1/search` across Purchase Orders, Raw Materials, and Production Batches (`search.routes.ts`) and included `actor` on `/api/v1/org/audit-logs` (`org.routes.ts`).

### Frontend Enterprise Transformation (`apps/web/src/`)

- **Public Landing Page & Split Auth (`LandingPage.tsx`, `LoginPage.tsx`, `App.tsx`):** Hero overview, 6 operational capability cards, Kottravai AI showcase, security architecture strip, public footer, and seamless Sign-In toggle.
- **Responsive Enterprise Shell (`AppShell.tsx`, `styles.css`):** Grouped navigation sidebar with mobile drawer, interactive grouped Global Search popover with module jump links, categorized Alerts + Mark All Read inbox, workspace footer, and print CSS.
- **Zero-Raw-ID Smart Forms & Founder Action Center across All 8 Modules (`DashboardPage`, `OrdersPage`, `ProcurementInventoryPage`, `ProductionPage`, `BomPage`, `QualityPage`, `ArtisansPaymentsPage`, `OrgPage`, `AIChatPage`):** Searchable dropdowns everywhere, multi-line Order & PO builders, 1-click Reorder-to-PO prefill, BOM cost & margin rollup, inline QC corrective action modal, checkbox-driven Artisan Payroll Settlement + Payment processing + Print Slips, CSV exports on every table, and 1-click **"Ask Kottravai AI"** prompt handoffs.
