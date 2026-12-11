import { useCallback, useEffect, useState } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import type { NavSection } from '../components/layout/navConfig.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { formatInr } from '../components/ui/csvExport.ts';
import {
  IconAlertTriangle,
  IconArrowRight,
  IconArtisans,
  IconOrders,
  IconPrinter,
  IconProcurement,
  IconProduction,
  IconQuality,
  IconRefresh,
  IconSparkles,
} from '../components/ui/Icons.tsx';
import { KpiCard } from '../components/ui/KpiCard.tsx';
import { DonutChart, HorizontalBarList, YieldGauge } from '../components/ui/StatCharts.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';

interface SummaryBucket {
  status?: string;
  outcome?: string;
  _count: { _all: number };
  _sum?: { totalAmount?: string };
}

interface OperationalSummary {
  salesOrders?: SummaryBucket[];
  purchaseOrders?: SummaryBucket[];
  productionBatches?: SummaryBucket[];
  qualityInspections?: SummaryBucket[];
  payments?: SummaryBucket[];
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

interface AnalyticsData {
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

const ORDER_STATUS_COLORS: Record<string, string> = {
  DRAFT: '#9b8f85',
  CONFIRMED: '#185a66',
  IN_PRODUCTION: '#b67213',
  DISPATCHED: '#9e3e20',
  FULFILLED: '#1d6b4a',
  CANCELLED: '#b4232a',
};

export function DashboardPage({
  onNavigate,
  onAskAi,
}: {
  onNavigate?: (next: NavSection) => void;
  onAskAi?: (prompt: string) => void;
}) {
  const { user } = useAuth();
  const [summary, setSummary] = useState<OperationalSummary | null>(null);
  const [finance, setFinance] = useState<FinanceSummary | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchAll = useCallback(async () => {
    const [sumRes, finRes, anaRes] = await Promise.all([
      apiRequest<OperationalSummary>('/api/v1/dashboard/summary'),
      apiRequest<FinanceSummary>('/api/v1/finance/summary'),
      apiRequest<AnalyticsData>('/api/v1/dashboard/analytics'),
    ]);
    return {
      summary: sumRes.data,
      finance: finRes.data,
      analytics: anaRes.data,
    };
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAll();
      setSummary(data.summary);
      setFinance(data.finance);
      setAnalytics(data.analytics);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [fetchAll]);

  useEffect(() => {
    let cancelled = false;
    async function run(): Promise<void> {
      try {
        const data = await fetchAll();
        if (!cancelled) {
          setSummary(data.summary);
          setFinance(data.finance);
          setAnalytics(data.analytics);
          setError(null);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof ApiClientError ? err.message : 'Failed to load dashboard.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [fetchAll]);

  const orderSegments =
    analytics?.orders?.revenueByStatus.map((row) => ({
      label: row.status.replaceAll('_', ' '),
      value: row.count,
      color: ORDER_STATUS_COLORS[row.status] ?? '#6c6159',
    })) ??
    summary?.salesOrders?.map((b) => ({
      label: (b.status ?? 'OTHER').replaceAll('_', ' '),
      value: b._count._all,
      color: ORDER_STATUS_COLORS[b.status ?? ''] ?? '#6c6159',
    })) ??
    [];

  const clusterBars =
    analytics?.production?.clusterBreakdown.map((c) => ({
      label: c.clusterName,
      sublabel: `${c.clusterCode} · ${String(c.batchCount)} batches`,
      valueLabel: `${String(c.producedUnits)} / ${String(c.targetUnits)} units`,
      percent: c.targetUnits > 0 ? Math.round((c.producedUnits / c.targetUnits) * 100) : 0,
      color: '#9e3e20',
    })) ?? [];

  const totalActionAlerts =
    (analytics?.orders?.overdueCount ?? 0) +
    (analytics?.procurement?.overdueCount ?? 0) +
    (analytics?.inventory?.belowThresholdCount ?? 0) +
    (analytics?.quality?.pendingCount ?? 0) +
    (analytics?.workforce?.pendingEarningsCount ?? 0);

  return (
    <div>
      <div className="page-head">
        <div>
          <span className="page-eyebrow">
            <IconSparkles size={12} /> Executive Operations Command
          </span>
          <h1>Welcome back, {user?.fullName.split(' ')[0] ?? 'Leader'}</h1>
          <p className="page-subtitle">
            Live order pipeline, multi-cluster manufacturing output, QC yield &amp; artisan payroll
            standing.
          </p>
        </div>

        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              window.print();
            }}
          >
            <IconPrinter size={15} /> Print Briefing
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={loading}
            onClick={() => {
              void reload();
            }}
          >
            <IconRefresh size={15} /> {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          {onAskAi && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                onAskAi(
                  'Give me an executive operational briefing across overdue orders, low-stock reorder alerts, active production batches, QC defects, and unpaid artisan earnings.',
                );
              }}
            >
              <IconSparkles size={15} /> AI Executive Brief
            </button>
          )}
        </div>
      </div>

      <AlertBanner kind="error" message={error} />

      <div className="kpi-grid">
        <KpiCard
          label="Order Book Revenue"
          tone="brand"
          icon={<IconOrders size={16} />}
          value={formatInr(finance?.salesTotal ?? 0)}
          sub={`${String(finance?.salesOrderCount ?? analytics?.orders?.totalCount ?? 0)} orders · ${String(analytics?.orders?.openCount ?? 0)} open`}
          trend={
            analytics?.orders
              ? `${String(analytics.orders.fulfillmentRatePct)}% fulfilled`
              : undefined
          }
        />
        <KpiCard
          label="Production Progress"
          tone="default"
          icon={<IconProduction size={16} />}
          value={`${String(analytics?.production?.totalProducedUnits ?? 0)} / ${String(analytics?.production?.totalTargetUnits ?? 0)}`}
          sub={`${String(analytics?.production?.activePlans ?? 0)} active plans · ${String(analytics?.production?.completedBatches ?? 0)} completed batches`}
        />
        <KpiCard
          label="Material & PO Risk"
          tone={(analytics?.inventory?.belowThresholdCount ?? 0) > 0 ? 'warning' : 'success'}
          icon={<IconProcurement size={16} />}
          value={`${String(analytics?.inventory?.belowThresholdCount ?? 0)} Low Stock`}
          sub={`Procurement: ${formatInr(finance?.procurementTotal ?? 0)} · ${String(analytics?.procurement?.overdueCount ?? 0)} overdue POs`}
        />
        <KpiCard
          label="First-Pass Quality Yield"
          tone={(analytics?.quality?.failedCount ?? 0) > 0 ? 'warning' : 'success'}
          icon={<IconQuality size={16} />}
          value={`${String(analytics?.quality?.passYieldPct ?? 100)}%`}
          sub={`${String(analytics?.quality?.pendingCount ?? 0)} pending · ${String(analytics?.quality?.reworkCount ?? 0)} rework · ${String(analytics?.quality?.failedCount ?? 0)} failed`}
        />
        <KpiCard
          label="Artisan Payable Pool"
          tone="default"
          icon={<IconArtisans size={16} />}
          value={formatInr(
            analytics?.workforce?.unpaidEarningsTotal ?? finance?.unpaidArtisanEarnings ?? 0,
          )}
          sub={`Paid to date: ${formatInr(analytics?.workforce?.paidTotal ?? finance?.paidArtisanTotal ?? 0)} · ${String(analytics?.workforce?.activeArtisans ?? 0)} active`}
        />
      </div>

      {/* Bottleneck Action Workbench */}
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>
              <IconAlertTriangle
                size={17}
                style={{
                  verticalAlign: 'text-bottom',
                  marginRight: '0.4rem',
                  color: 'var(--gold)',
                }}
              />
              Needs Attention Today
            </h2>
            <p>
              {totalActionAlerts > 0
                ? `${String(totalActionAlerts)} operational bottleneck items detected across clusters.`
                : 'All workflows are operating cleanly within SLA targets.'}
            </p>
          </div>
          {onAskAi && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                onAskAi(
                  'Which raw materials are below reorder level and which sales orders are overdue?',
                );
              }}
            >
              <IconSparkles size={14} /> Analyze Bottlenecks
            </button>
          )}
        </div>

        <div className="kpi-grid" style={{ marginBottom: 0 }}>
          <div className="panel" style={{ marginBottom: 0, background: '#fcfaf6' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="kpi-label">Overdue Sales Orders</span>
              <StatusBadge
                status={(analytics?.orders?.overdueCount ?? 0) > 0 ? 'PENDING' : 'ACTIVE'}
              />
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, margin: '0.4rem 0' }}>
              {analytics?.orders?.overdueCount ?? 0} overdue ·{' '}
              {analytics?.orders?.dueSoonCount ?? 0} due soon
            </div>
            {onNavigate && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  onNavigate('orders');
                }}
              >
                Open Orders <IconArrowRight size={13} />
              </button>
            )}
          </div>

          <div className="panel" style={{ marginBottom: 0, background: '#fcfaf6' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="kpi-label">Low-Stock Raw Materials</span>
              <StatusBadge
                status={
                  (analytics?.inventory?.belowThresholdCount ?? 0) > 0
                    ? 'REWORK_REQUIRED'
                    : 'ACTIVE'
                }
              />
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, margin: '0.4rem 0' }}>
              {analytics?.inventory?.belowThresholdCount ?? 0} /{' '}
              {analytics?.inventory?.totalRawMaterials ?? 0} materials low
            </div>
            {onNavigate && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  onNavigate('procurement');
                }}
              >
                Replenish Stock <IconArrowRight size={13} />
              </button>
            )}
          </div>

          <div className="panel" style={{ marginBottom: 0, background: '#fcfaf6' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="kpi-label">QC Inspection Queue</span>
              <StatusBadge
                status={(analytics?.quality?.pendingCount ?? 0) > 0 ? 'PENDING' : 'PASSED'}
              />
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, margin: '0.4rem 0' }}>
              {analytics?.quality?.pendingCount ?? 0} pending ·{' '}
              {(analytics?.quality?.reworkCount ?? 0) + (analytics?.quality?.failedCount ?? 0)} CAPA
            </div>
            {onNavigate && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  onNavigate('quality');
                }}
              >
                Review QC <IconArrowRight size={13} />
              </button>
            )}
          </div>

          <div className="panel" style={{ marginBottom: 0, background: '#fcfaf6' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="kpi-label">Pending Artisan Payouts</span>
              <StatusBadge
                status={(analytics?.workforce?.pendingEarningsCount ?? 0) > 0 ? 'PENDING' : 'PAID'}
              />
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, margin: '0.4rem 0' }}>
              {analytics?.workforce?.pendingEarningsCount ?? 0} pending ·{' '}
              {analytics?.workforce?.approvedEarningsCount ?? 0} ready
            </div>
            {onNavigate && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  onNavigate('artisans');
                }}
              >
                Settle Payroll <IconArrowRight size={13} />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Visual Analytics Row */}
      <div className="charts-grid">
        <section className="panel" style={{ marginBottom: 0 }}>
          <div className="panel-head">
            <div>
              <h3>Order Pipeline Breakdown</h3>
              <p>Distribution of sales orders by lifecycle stage</p>
            </div>
          </div>
          <DonutChart
            segments={orderSegments}
            centerValue={String(analytics?.orders?.totalCount ?? 0)}
            centerLabel="Orders"
            emptyLabel="No sales orders recorded yet."
          />
        </section>

        <section className="panel" style={{ marginBottom: 0 }}>
          <div className="panel-head">
            <div>
              <h3>Cluster Production Achievement</h3>
              <p>Produced vs. planned unit targets per craft hub</p>
            </div>
          </div>
          <HorizontalBarList
            items={clusterBars}
            emptyLabel="No cluster production batches recorded yet."
          />
        </section>

        <section className="panel" style={{ marginBottom: 0 }}>
          <div className="panel-head">
            <div>
              <h3>Quality Assurance &amp; Workforce Health</h3>
              <p>Inspection yield &amp; recent 30-day artisan attendance</p>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <YieldGauge
              percent={analytics?.quality?.passYieldPct ?? 100}
              label="Passed Inspection Units"
              sublabel={`${String(analytics?.quality?.totalInspected ?? 0)} inspected · ${String(analytics?.quality?.totalRejected ?? 0)} rejected/reworked`}
              color="#1d6b4a"
            />
            <YieldGauge
              percent={analytics?.orders?.fulfillmentRatePct ?? 0}
              label="Sales Order Fulfillment"
              sublabel={`${String(analytics?.orders?.fulfilledCount ?? 0)} fulfilled of active orders`}
              color="#9e3e20"
            />
          </div>
        </section>
      </div>

      {/* Low Stock Heat Table + Overdue Watchlist */}
      <div className="charts-grid" style={{ marginTop: '1.15rem' }}>
        <section className="panel" style={{ marginBottom: 0 }}>
          <div className="panel-head">
            <div>
              <h3>Low-Stock Reorder Heatmap</h3>
              <p>Raw materials currently at or below threshold</p>
            </div>
            {onNavigate && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  onNavigate('procurement');
                }}
              >
                Create PO
              </button>
            )}
          </div>
          {!analytics?.inventory?.topAlerts.length ? (
            <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
              All active raw materials are healthy above reorder levels.
            </p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Material</th>
                    <th>On Hand</th>
                    <th>Reorder Level</th>
                    <th>Shortfall</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.inventory.topAlerts.map((item) => (
                    <tr key={item.rawMaterialId}>
                      <td>
                        <span className="cell-title">{item.name}</span>
                        <span className="cell-sub mono">{item.sku}</span>
                      </td>
                      <td className="mono">
                        {item.onHand} {item.unitOfMeasure}
                      </td>
                      <td className="mono">
                        {item.reorderThreshold} {item.unitOfMeasure}
                      </td>
                      <td>
                        <span className="badge badge-danger">
                          -{item.shortfall} {item.unitOfMeasure}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel" style={{ marginBottom: 0 }}>
          <div className="panel-head">
            <div>
              <h3>Overdue Fulfillment &amp; Supplier Watchlist</h3>
              <p>Orders &amp; POs past scheduled delivery dates</p>
            </div>
          </div>
          {!analytics?.orders?.overdueOrders.length &&
          !analytics?.procurement?.overduePos.length ? (
            <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
              Zero overdue buyer orders or purchase orders right now.
            </p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Document</th>
                    <th>Counterparty</th>
                    <th>Value</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.orders?.overdueOrders.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <span className="cell-title mono">{o.orderNumber}</span>
                        <span className="cell-sub">
                          Due {o.dueDate ? new Date(o.dueDate).toLocaleDateString() : 'N/A'}
                        </span>
                      </td>
                      <td>{o.customerName}</td>
                      <td className="mono">{formatInr(o.totalAmount)}</td>
                      <td>
                        <StatusBadge status={o.status} />
                      </td>
                    </tr>
                  ))}
                  {analytics.procurement?.overduePos.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <span className="cell-title mono">{p.poNumber}</span>
                        <span className="cell-sub">
                          ETA{' '}
                          {p.expectedDate ? new Date(p.expectedDate).toLocaleDateString() : 'N/A'}
                        </span>
                      </td>
                      <td>{p.supplierName}</td>
                      <td className="mono">{formatInr(p.totalAmount)}</td>
                      <td>
                        <StatusBadge status={p.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
