import { useEffect, useState } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { KpiCard, ProgressBarRow } from '../components/ui/KpiCard.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { formatInr } from '../components/ui/csvExport.ts';
import type { NavSection } from '../layout/AppShell.tsx';

interface StatusGroup {
  status?: string;
  outcome?: string;
  _count: { _all: number };
}

interface DashboardSummary {
  salesOrders?: StatusGroup[];
  purchaseOrders?: StatusGroup[];
  productionBatches?: StatusGroup[];
  qualityInspections?: StatusGroup[];
}

interface FinanceSummary {
  currency: string;
  salesTotal?: string;
  salesOrderCount?: number;
  procurementTotal?: string;
  purchaseOrderCount?: number;
  unpaidArtisanEarnings?: string;
  paidArtisanTotal?: string;
}

interface ExecutiveAnalytics {
  generatedAt: string;
  orders?: {
    totalCount: number;
    openCount: number;
    overdueCount: number;
    dueSoonCount: number;
    fulfilledCount: number;
    fulfillmentRatePct: number;
    overdueOrders: Array<{
      id: string;
      orderNumber: string;
      customerName: string;
      dueDate: string | null;
      totalAmount: string;
      status: string;
    }>;
    revenueByStatus: Array<{ status: string; count: number; amount: number }>;
  };
  procurement?: {
    totalCount: number;
    openCount: number;
    overdueCount: number;
    overduePos: Array<{
      id: string;
      poNumber: string;
      supplierName: string;
      expectedDate: string | null;
      totalAmount: string;
      status: string;
    }>;
  };
  inventory?: {
    totalRawMaterials: number;
    belowThresholdCount: number;
    topAlerts: Array<{
      rawMaterialId: string;
      sku: string;
      name: string;
      unitOfMeasure: string;
      onHand: number;
      reorderThreshold: number;
      shortfall: number;
    }>;
  };
  production?: {
    activePlans: number;
    totalBatches: number;
    completedBatches: number;
    totalTargetUnits: number;
    totalProducedUnits: number;
    clusterBreakdown: Array<{
      clusterCode: string;
      clusterName: string;
      batchCount: number;
      targetUnits: number;
      producedUnits: number;
    }>;
  };
  quality?: {
    totalInspections: number;
    pendingCount: number;
    reworkCount: number;
    failedCount: number;
    totalInspected: number;
    totalRejected: number;
    passYieldPct: number;
  };
  workforce?: {
    activeArtisans: number;
    recentPresentCount: number;
    pendingEarningsCount: number;
    approvedEarningsCount: number;
    unpaidEarningsTotal: string;
    paidTotal: string;
  };
}

export function DashboardPage({
  onNavigate,
  onAskAi,
}: {
  onNavigate?: (section: NavSection) => void;
  onAskAi?: (prompt: string) => void;
} = {}) {
  const { user, hasPermission } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [finance, setFinance] = useState<FinanceSummary | null>(null);
  const [analytics, setAnalytics] = useState<ExecutiveAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load(): Promise<void> {
      try {
        const [dashRes, finRes, analyticsRes] = await Promise.all([
          apiRequest<DashboardSummary>('/api/v1/dashboard/summary', { signal: controller.signal }),
          apiRequest<FinanceSummary>('/api/v1/finance/summary', { signal: controller.signal }),
          apiRequest<ExecutiveAnalytics>('/api/v1/dashboard/analytics', {
            signal: controller.signal,
          }),
        ]);
        setSummary(dashRes.data);
        setFinance(finRes.data);
        setAnalytics(analyticsRes.data);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(err instanceof ApiClientError ? err.message : 'Failed to load dashboard.');
      } finally {
        setLoading(false);
      }
    }
    void load();
    return () => {
      controller.abort();
    };
  }, []);

  if (loading) {
    return <p>Loading executive command center...</p>;
  }

  const maxRev = Math.max(1, ...(analytics?.orders?.revenueByStatus.map((r) => r.amount) ?? [1]));

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Welcome back, {user?.fullName ?? 'Operations Team'}</h1>
          <p>
            Real-time operational health across sales fulfillment, procurement, cluster production,
            quality yield, and artisan payroll.
          </p>
        </div>
        <div className="page-actions">
          {onAskAi && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                onAskAi(
                  'Give me an executive operational briefing across overdue orders, low stock alerts, quality inspections, and unpaid earnings.',
                );
              }}
            >
              Brief Me With Kottravai AI
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              window.print();
            }}
          >
            Print Executive Summary
          </button>
        </div>
      </div>

      <AlertBanner kind="error" message={error} />

      {/* Top Executive KPI Row */}
      <div className="grid-cards">
        {finance?.salesTotal !== undefined && analytics?.orders && (
          <KpiCard
            label="Active Sales Pipeline"
            value={formatInr(finance.salesTotal)}
            hint={`${String(analytics.orders.openCount)} open • ${String(analytics.orders.overdueCount)} overdue • ${String(analytics.orders.fulfillmentRatePct)}% fulfilled`}
            tone={analytics.orders.overdueCount > 0 ? 'warning' : 'success'}
            action={
              onNavigate && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    onNavigate('orders');
                  }}
                >
                  Open Orders →
                </button>
              )
            }
          />
        )}

        {analytics?.inventory && (
          <KpiCard
            label="Inventory Reorder Health"
            value={`${String(analytics.inventory.belowThresholdCount)} Alerts`}
            hint={`Out of ${String(analytics.inventory.totalRawMaterials)} active raw materials`}
            tone={analytics.inventory.belowThresholdCount > 0 ? 'danger' : 'success'}
            action={
              onNavigate && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    onNavigate('procurement');
                  }}
                >
                  Review Stock →
                </button>
              )
            }
          />
        )}

        {analytics?.production && (
          <KpiCard
            label="Production Execution"
            value={`${String(analytics.production.totalProducedUnits)} / ${String(analytics.production.totalTargetUnits)}`}
            hint={`${String(analytics.production.activePlans)} active plans • ${String(analytics.production.completedBatches)}/${String(analytics.production.totalBatches)} batches done`}
            action={
              onNavigate && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    onNavigate('production');
                  }}
                >
                  Open Shop Floor →
                </button>
              )
            }
          />
        )}

        {analytics?.quality && (
          <KpiCard
            label="Quality First-Pass Yield"
            value={`${String(analytics.quality.passYieldPct)}%`}
            hint={`${String(analytics.quality.pendingCount)} pending • ${String(analytics.quality.reworkCount)} rework`}
            tone={analytics.quality.passYieldPct >= 95 ? 'success' : 'warning'}
            action={
              onNavigate && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    onNavigate('quality');
                  }}
                >
                  Open QC →
                </button>
              )
            }
          />
        )}

        {analytics?.workforce && hasPermission('payments:read') && (
          <KpiCard
            label="Artisan Payroll Due"
            value={formatInr(analytics.workforce.unpaidEarningsTotal)}
            hint={`${formatInr(analytics.workforce.paidTotal)} settled • ${String(analytics.workforce.activeArtisans)} artisans`}
            tone={Number(analytics.workforce.unpaidEarningsTotal) > 0 ? 'warning' : 'success'}
            action={
              onNavigate && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    onNavigate('artisans');
                  }}
                >
                  Settle Payroll →
                </button>
              )
            }
          />
        )}
      </div>

      {/* Visual Analytics Bars */}
      <div className="grid-two">
        {analytics?.orders && (
          <div className="card">
            <div className="card-header-row">
              <h3>Order Revenue Pipeline</h3>
              {onAskAi && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    onAskAi('Show order summary and highlight overdue risks.');
                  }}
                >
                  Ask AI
                </button>
              )}
            </div>
            {analytics.orders.revenueByStatus.length === 0 ? (
              <p>No sales orders yet.</p>
            ) : (
              analytics.orders.revenueByStatus.map((row) => (
                <ProgressBarRow
                  key={row.status}
                  label={`${row.status} (${String(row.count)} orders)`}
                  valueLabel={formatInr(row.amount)}
                  percent={Math.round((row.amount / maxRev) * 100)}
                  tone={
                    row.status === 'FULFILLED'
                      ? 'success'
                      : row.status === 'DRAFT'
                        ? 'warning'
                        : 'primary'
                  }
                />
              ))
            )}
          </div>
        )}

        {analytics?.production && (
          <div className="card">
            <div className="card-header-row">
              <h3>Cluster Output vs Target</h3>
              {onNavigate && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    onNavigate('production');
                  }}
                >
                  Manage Batches →
                </button>
              )}
            </div>
            {analytics.production.clusterBreakdown.length === 0 ? (
              <p>No production batches yet.</p>
            ) : (
              analytics.production.clusterBreakdown.map((c) => {
                const pct =
                  c.targetUnits > 0 ? Math.round((c.producedUnits / c.targetUnits) * 100) : 0;
                return (
                  <ProgressBarRow
                    key={c.clusterCode}
                    label={`${c.clusterCode} — ${c.clusterName} (${String(c.batchCount)} batches)`}
                    valueLabel={`${String(c.producedUnits)} / ${String(c.targetUnits)} (${String(pct)}%)`}
                    percent={pct}
                    tone={pct >= 90 ? 'success' : pct >= 50 ? 'primary' : 'warning'}
                  />
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Needs Attention Action Queue */}
      <div className="grid-two">
        {analytics?.orders && analytics.orders.overdueOrders.length > 0 && (
          <div className="card">
            <div className="card-header-row">
              <h3>Needs Attention: Overdue Orders</h3>
              <StatusBadge status={`${String(analytics.orders.overdueCount)} OVERDUE`} />
            </div>
            {analytics.orders.overdueOrders.map((o) => (
              <div
                key={o.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '0.5rem 0',
                  borderBottom: '1px solid var(--border)',
                  gap: '0.5rem',
                }}
              >
                <div>
                  <strong>{o.orderNumber}</strong> — {o.customerName}
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    Due {o.dueDate ? o.dueDate.slice(0, 10) : '-'} • {formatInr(o.totalAmount)}
                  </div>
                </div>
                {onNavigate && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      onNavigate('orders');
                    }}
                  >
                    Fulfill
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {analytics?.inventory && analytics.inventory.topAlerts.length > 0 && (
          <div className="card">
            <div className="card-header-row">
              <h3>Needs Attention: Material Shortfalls</h3>
              <StatusBadge
                status={`${String(analytics.inventory.belowThresholdCount)} LOW STOCK`}
              />
            </div>
            {analytics.inventory.topAlerts.map((a) => (
              <div
                key={a.rawMaterialId}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '0.5rem 0',
                  borderBottom: '1px solid var(--border)',
                  gap: '0.5rem',
                }}
              >
                <div>
                  <strong>{a.sku}</strong> — {a.name}
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    On-hand {String(a.onHand)} / Threshold {String(a.reorderThreshold)}{' '}
                    {a.unitOfMeasure} (Short {String(a.shortfall)})
                  </div>
                </div>
                {onNavigate && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      onNavigate('procurement');
                    }}
                  >
                    Replenish
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Operational Status Breakdown Cards */}
      {summary && (
        <div className="grid-cards">
          {summary.purchaseOrders && (
            <div className="stat-card">
              <h3>Purchase Orders</h3>
              {summary.purchaseOrders.length === 0 ? (
                <p>No purchase orders yet.</p>
              ) : (
                summary.purchaseOrders.map((g, i) => (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      marginBottom: '0.25rem',
                    }}
                  >
                    <StatusBadge status={g.status ?? 'UNKNOWN'} />
                    <strong>{g._count._all}</strong>
                  </div>
                ))
              )}
            </div>
          )}

          {summary.productionBatches && (
            <div className="stat-card">
              <h3>Production Batches</h3>
              {summary.productionBatches.length === 0 ? (
                <p>No batches yet.</p>
              ) : (
                summary.productionBatches.map((g, i) => (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      marginBottom: '0.25rem',
                    }}
                  >
                    <StatusBadge status={g.status ?? 'UNKNOWN'} />
                    <strong>{g._count._all}</strong>
                  </div>
                ))
              )}
            </div>
          )}

          {summary.qualityInspections && (
            <div className="stat-card">
              <h3>Quality Inspections</h3>
              {summary.qualityInspections.length === 0 ? (
                <p>No inspections yet.</p>
              ) : (
                summary.qualityInspections.map((g, i) => (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      marginBottom: '0.25rem',
                    }}
                  >
                    <StatusBadge status={g.outcome ?? 'UNKNOWN'} />
                    <strong>{g._count._all}</strong>
                  </div>
                ))
              )}
            </div>
          )}

          {finance && (
            <div className="stat-card">
              <h3>Operational Finance ({finance.currency})</h3>
              {finance.salesTotal !== undefined && (
                <p style={{ margin: '0.25rem 0' }}>Sales: {formatInr(finance.salesTotal)}</p>
              )}
              {finance.procurementTotal !== undefined && (
                <p style={{ margin: '0.25rem 0' }}>
                  Procurement: {formatInr(finance.procurementTotal)}
                </p>
              )}
              {finance.unpaidArtisanEarnings !== undefined && (
                <p style={{ margin: '0.25rem 0' }}>
                  Unpaid Earnings: {formatInr(finance.unpaidArtisanEarnings)}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
