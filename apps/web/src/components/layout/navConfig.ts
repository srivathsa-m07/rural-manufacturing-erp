export type NavSection =
  | 'dashboard'
  | 'orders'
  | 'procurement'
  | 'production'
  | 'bom'
  | 'quality'
  | 'artisans'
  | 'org'
  | 'assistant';

export interface NavItemConfig {
  id: NavSection;
  label: string;
  group: string;
  description: string;
  permission?: string;
  isAi?: boolean;
}

export const NAV_ITEMS: readonly NavItemConfig[] = [
  {
    id: 'dashboard',
    label: 'Command Center',
    group: 'Executive',
    description: 'Cross-cluster KPIs, bottlenecks & live operational pulse',
  },
  {
    id: 'orders',
    label: 'Orders & Buyers',
    group: 'Operations',
    description: 'Sales orders, dispatch slips, B2B buyers & fulfillment',
    permission: 'orders:read',
  },
  {
    id: 'procurement',
    label: 'Procurement & Stock',
    group: 'Operations',
    description: 'Raw material inventory, reorder alerts, POs & GRN',
    permission: 'inventory:read',
  },
  {
    id: 'production',
    label: 'Production Floor',
    group: 'Manufacturing',
    description: 'Production plans, cluster batches, BOM issue & work logs',
    permission: 'production:read',
  },
  {
    id: 'bom',
    label: 'BOM & Costing',
    group: 'Manufacturing',
    description: 'Product recipes, unit margin breakdowns & shortage simulator',
    permission: 'production:read',
  },
  {
    id: 'quality',
    label: 'Quality & CAPA',
    group: 'Manufacturing',
    description: 'Batch QC inspections, yield metrics & corrective actions',
    permission: 'quality:read',
  },
  {
    id: 'artisans',
    label: 'Artisans & Payroll',
    group: 'People & Gov',
    description: 'Craftsperson roster, attendance, piece rates & payouts',
    permission: 'artisans:read',
  },
  {
    id: 'org',
    label: 'Clusters & Audit',
    group: 'People & Gov',
    description: 'Manufacturing hubs, staff RBAC roles & mutation trail',
    permission: 'audit:read',
  },
  {
    id: 'assistant',
    label: 'Kottravai AI',
    group: 'Intelligence',
    description: 'Read-only Gemini + LangGraph operational copilot',
    isAi: true,
  },
];

export const NAV_GROUPS = [
  'Executive',
  'Operations',
  'Manufacturing',
  'People & Gov',
  'Intelligence',
] as const;
