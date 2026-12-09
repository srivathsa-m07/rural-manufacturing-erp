import { useEffect, useState } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';

interface StatusGroup {
  status?: string;
  outcome?: string;
  _count: { _all: number };
  _sum?: { totalAmount?: string | null };
}

interface DashboardSummary {
  salesOrders?: StatusGroup[];
  purchaseOrders?: StatusGroup[];
  productionBatches?: StatusGroup[];
  qualityInspections?: StatusGroup[];
  payments?: StatusGroup[];
}

interface FinanceSummary {
  currency: string;
  salesTotal?: string;
  procurementTotal?: string;
  unpaidArtisanEarnings?: string;
  paidArtisanTotal?: string;
}

export function DashboardPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [finance, setFinance] = useState<FinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load(): Promise<void> {
      try {
        const [dashRes, finRes] = await Promise.all([
          apiRequest<DashboardSummary>('/api/v1/dashboard/summary', { signal: controller.signal }),
          apiRequest<FinanceSummary>('/api/v1/finance/summary', { signal: controller.signal }),
        ]);
        setSummary(dashRes.data);
        setFinance(finRes.data);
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

  if (loading) return <p>Loading operational summary...</p>;

  return (
    <div>
      <AlertBanner kind="error" message={error} />
      {summary && (
        <div className="grid-cards">
          {summary.salesOrders && (
            <div className="stat-card">
              <h3>Sales Orders</h3>
              {summary.salesOrders.length === 0 ? (
                <p>No orders yet.</p>
              ) : (
                summary.salesOrders.map((g, i) => (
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
              {finance.salesTotal !== undefined && <p>Sales: {finance.salesTotal}</p>}
              {finance.procurementTotal !== undefined && (
                <p>Procurement: {finance.procurementTotal}</p>
              )}
              {finance.unpaidArtisanEarnings !== undefined && (
                <p>Unpaid Earnings: {finance.unpaidArtisanEarnings}</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
