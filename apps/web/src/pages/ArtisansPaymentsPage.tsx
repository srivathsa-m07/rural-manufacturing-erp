import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { DataTable } from '../components/ui/DataTable.tsx';
import { KpiCard } from '../components/ui/KpiCard.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { downloadCsv, formatInr, suggestDocCode } from '../components/ui/csvExport.ts';

interface ClusterOption {
  id: string;
  code: string;
  name: string;
}

interface ProductOption {
  id: string;
  sku: string;
  name: string;
}

interface Artisan {
  id: string;
  artisanCode: string;
  fullName: string;
  isActive: boolean;
  clusterId: string;
  cluster?: { code: string; name: string };
}

interface AttendanceRow {
  id: string;
  attendanceDate: string;
  status: string;
  notes: string | null;
  artisan: { id: string; artisanCode: string; fullName: string };
  cluster: { id: string; code: string; name: string };
}

interface WorkRateRow {
  id: string;
  rateBasis: string;
  rateAmount: string;
  currency: string;
  effectiveFrom: string;
  isActive: boolean;
  cluster: { id: string; code: string; name: string } | null;
  product: { id: string; sku: string; name: string } | null;
}

interface WorkLogOption {
  id: string;
  workDate: string;
  quantityCompleted: string;
  artisan: { id: string; fullName: string };
  productionBatch: { batchNumber: string };
}

interface EarningRow {
  id: string;
  artisanId: string;
  appliedRateAmount: string;
  quantityOrUnits: string;
  grossAmount: string;
  currency: string;
  status: string;
  earnedDate: string;
  paymentId: string | null;
  artisan: { id: string; artisanCode: string; fullName: string };
  workRate: { id: string; rateBasis: string; rateAmount: string } | null;
  payment: { id: string; paymentReference: string; status: string } | null;
}

interface PaymentRow {
  id: string;
  paymentReference: string;
  totalAmount: string;
  currency: string;
  status: string;
  paidAt: string | null;
  notes: string | null;
  artisan: { id: string; artisanCode: string; fullName: string };
  earnings: Array<{ id: string; grossAmount: string }>;
}

type ArtisanTab = 'artisans' | 'attendance' | 'rates' | 'earnings';

export function ArtisansPaymentsPage() {
  const { hasPermission } = useAuth();
  const canWriteArtisans = hasPermission('artisans:write');
  const canReadPayments = hasPermission('payments:read');
  const canWritePayments = hasPermission('payments:write');
  const canReadOrders = hasPermission('orders:read');
  const canReadProduction = hasPermission('production:read');

  const [tab, setTab] = useState<ArtisanTab>('artisans');
  const [artisans, setArtisans] = useState<Artisan[]>([]);
  const [clusters, setClusters] = useState<ClusterOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [workRates, setWorkRates] = useState<WorkRateRow[]>([]);
  const [workLogs, setWorkLogs] = useState<WorkLogOption[]>([]);
  const [earnings, setEarnings] = useState<EarningRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [artisanCode, setArtisanCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [clusterId, setClusterId] = useState('');

  const [attArtisanId, setAttArtisanId] = useState('');
  const [attDate, setAttDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [attStatus, setAttStatus] = useState<'PRESENT' | 'ABSENT' | 'HALF_DAY' | 'LEAVE'>(
    'PRESENT',
  );
  const [attNotes, setAttNotes] = useState('');

  const [rateClusterId, setRateClusterId] = useState('');
  const [rateProductId, setRateProductId] = useState('');
  const [rateBasis, setRateBasis] = useState<'PER_UNIT' | 'PER_HOUR' | 'PER_DAY'>('PER_UNIT');
  const [rateAmount, setRateAmount] = useState('');
  const [rateEffectiveFrom, setRateEffectiveFrom] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );

  const [earnArtisanId, setEarnArtisanId] = useState('');
  const [earnRateId, setEarnRateId] = useState('');
  const [earnWorkLogId, setEarnWorkLogId] = useState('');
  const [earnUnits, setEarnUnits] = useState('');
  const [earnDate, setEarnDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [payReference, setPayReference] = useState(() => suggestDocCode('PAY'));
  const [payArtisanId, setPayArtisanId] = useState('');
  const [selectedEarningIds, setSelectedEarningIds] = useState<string[]>([]);
  const [payNotes, setPayNotes] = useState('');

  const fetchArtisanBundle = useCallback(async () => {
    const [artRes, clRes, attRes, rateRes] = await Promise.all([
      apiRequest<Artisan[]>('/api/v1/artisans?page=1&pageSize=100'),
      apiRequest<ClusterOption[]>('/api/v1/org/clusters'),
      apiRequest<AttendanceRow[]>('/api/v1/artisans/attendance?page=1&pageSize=50'),
      apiRequest<WorkRateRow[]>('/api/v1/artisans/work-rates?page=1&pageSize=50'),
    ]);
    const prodRes = canReadOrders
      ? await apiRequest<ProductOption[]>('/api/v1/products?page=1&pageSize=100')
      : null;
    const logRes = canReadProduction
      ? await apiRequest<WorkLogOption[]>('/api/v1/production/work-logs?page=1&pageSize=50')
      : null;
    const payPair = canReadPayments
      ? await Promise.all([
          apiRequest<EarningRow[]>('/api/v1/artisans/earnings?page=1&pageSize=100'),
          apiRequest<PaymentRow[]>('/api/v1/artisans/payments?page=1&pageSize=50'),
        ])
      : null;
    return { artRes, clRes, attRes, rateRes, prodRes, logRes, payPair };
  }, [canReadOrders, canReadPayments, canReadProduction]);

  const applyArtisanBundle = useCallback(
    (bundle: Awaited<ReturnType<typeof fetchArtisanBundle>>) => {
      setArtisans(bundle.artRes.data);
      setClusters(bundle.clRes.data);
      setAttendance(bundle.attRes.data);
      setWorkRates(bundle.rateRes.data);

      const firstCluster = bundle.clRes.data[0];
      if (firstCluster) setClusterId((prev) => prev || firstCluster.id);
      const firstArtisan = bundle.artRes.data[0];
      if (firstArtisan) {
        setAttArtisanId((prev) => prev || firstArtisan.id);
        setEarnArtisanId((prev) => prev || firstArtisan.id);
        setPayArtisanId((prev) => prev || firstArtisan.id);
      }
      const firstRate = bundle.rateRes.data[0];
      if (firstRate) setEarnRateId((prev) => prev || firstRate.id);

      if (bundle.prodRes) setProducts(bundle.prodRes.data);
      if (bundle.logRes) setWorkLogs(bundle.logRes.data);
      if (bundle.payPair) {
        setEarnings(bundle.payPair[0].data);
        setPayments(bundle.payPair[1].data);
      }
    },
    [],
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const bundle = await fetchArtisanBundle();
      applyArtisanBundle(bundle);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load artisan data.');
    } finally {
      setLoading(false);
    }
  }, [applyArtisanBundle, fetchArtisanBundle]);

  useEffect(() => {
    let cancelled = false;
    async function run(): Promise<void> {
      try {
        const bundle = await fetchArtisanBundle();
        if (!cancelled) {
          applyArtisanBundle(bundle);
          setError(null);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof ApiClientError ? err.message : 'Failed to load artisan data.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [applyArtisanBundle, fetchArtisanBundle]);

  async function handleCreateArtisan(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/artisans', {
        method: 'POST',
        body: JSON.stringify({
          artisanCode: artisanCode.trim(),
          fullName: fullName.trim(),
          clusterId,
        }),
      });
      setArtisanCode('');
      setFullName('');
      setSuccess('Artisan registered.');
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to register artisan.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordAttendance(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/artisans/attendance', {
        method: 'POST',
        body: JSON.stringify({
          artisanId: attArtisanId,
          attendanceDate: attDate,
          status: attStatus,
          ...(attNotes.trim() ? { notes: attNotes.trim() } : {}),
        }),
      });
      setAttNotes('');
      setSuccess('Attendance recorded.');
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to record attendance.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateWorkRate(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/artisans/work-rates', {
        method: 'POST',
        body: JSON.stringify({
          ...(rateClusterId ? { clusterId: rateClusterId } : {}),
          ...(rateProductId ? { productId: rateProductId } : {}),
          rateBasis,
          rateAmount,
          effectiveFrom: rateEffectiveFrom,
        }),
      });
      setRateAmount('');
      setSuccess('Work rate created.');
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create work rate.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateEarning(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/artisans/earnings', {
        method: 'POST',
        body: JSON.stringify({
          artisanId: earnArtisanId,
          ...(earnWorkLogId ? { workLogId: earnWorkLogId } : {}),
          workRateId: earnRateId,
          quantityOrUnits: earnUnits,
          earnedDate: earnDate,
        }),
      });
      setEarnUnits('');
      setEarnWorkLogId('');
      setSuccess('Artisan earning calculated and recorded.');
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to record earning.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApproveEarning(id: string): Promise<void> {
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/api/v1/artisans/earnings/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'APPROVED' }),
      });
      setSuccess('Earning approved for payout.');
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to approve earning.');
    }
  }

  async function handleCreatePayment(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/artisans/payments', {
        method: 'POST',
        body: JSON.stringify({
          paymentReference: payReference.trim(),
          artisanId: payArtisanId,
          earningIds: selectedEarningIds,
          ...(payNotes.trim() ? { notes: payNotes.trim() } : {}),
        }),
      });
      setPayReference(suggestDocCode('PAY'));
      setSelectedEarningIds([]);
      setPayNotes('');
      setSuccess('Payment settled and linked earnings marked PAID.');
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create payment.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleProcessPendingPayment(id: string): Promise<void> {
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/api/v1/artisans/payments/${id}/process`, { method: 'PATCH' });
      setSuccess('Pending payment marked PROCESSED and linked earnings marked PAID.');
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to process payment.');
    }
  }

  const eligibleEarningsForPay = earnings.filter(
    (e) =>
      e.artisanId === payArtisanId &&
      !e.paymentId &&
      (e.status === 'PENDING' || e.status === 'APPROVED'),
  );
  const selectedPayoutTotal = eligibleEarningsForPay
    .filter((e) => selectedEarningIds.includes(e.id))
    .reduce((sum, e) => sum + Number(e.grossAmount), 0);

  const unpaidTotal = earnings
    .filter((e) => e.status === 'PENDING' || e.status === 'APPROVED')
    .reduce((sum, e) => sum + Number(e.grossAmount), 0);
  const settledTotal = payments
    .filter((p) => p.status === 'PROCESSED')
    .reduce((sum, p) => sum + Number(p.totalAmount), 0);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Artisans, Attendance & Payroll Settlement</h1>
          <p>
            Manage artisan rosters, track attendance, configure fair piece rates, approve earnings,
            and settle batch payouts.
          </p>
        </div>
        <div className="page-actions">
          {canReadPayments && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={earnings.length === 0}
              onClick={() => {
                downloadCsv(
                  'kottravai-artisan-earnings.csv',
                  [
                    'Earned Date',
                    'Artisan Code',
                    'Artisan',
                    'Units',
                    'Rate',
                    'Gross (INR)',
                    'Status',
                    'Payment Ref',
                  ],
                  earnings.map((e) => [
                    e.earnedDate.slice(0, 10),
                    e.artisan.artisanCode,
                    e.artisan.fullName,
                    e.quantityOrUnits,
                    e.appliedRateAmount,
                    e.grossAmount,
                    e.status,
                    e.payment?.paymentReference ?? '',
                  ]),
                );
              }}
            >
              Export Payroll CSV
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              window.print();
            }}
          >
            Print Summary
          </button>
        </div>
      </div>

      {canReadPayments && (
        <div className="grid-cards">
          <KpiCard
            label="Active Artisans"
            value={String(artisans.length)}
            hint="Registered craft workers"
          />
          <KpiCard
            label="Unpaid Earnings Queue"
            value={formatInr(unpaidTotal)}
            hint="Pending + approved earnings due"
            tone={unpaidTotal > 0 ? 'warning' : 'success'}
          />
          <KpiCard
            label="Processed Payouts"
            value={formatInr(settledTotal)}
            hint={`${String(payments.filter((p) => p.status === 'PROCESSED').length)} settled disbursement(s)`}
            tone="success"
          />
        </div>
      )}

      <div className="tabs">
        <button
          type="button"
          className={tab === 'artisans' ? 'active' : ''}
          onClick={() => {
            setTab('artisans');
          }}
        >
          Artisans ({artisans.length})
        </button>
        <button
          type="button"
          className={tab === 'attendance' ? 'active' : ''}
          onClick={() => {
            setTab('attendance');
          }}
        >
          Attendance ({attendance.length})
        </button>
        <button
          type="button"
          className={tab === 'rates' ? 'active' : ''}
          onClick={() => {
            setTab('rates');
          }}
        >
          Work Rates ({workRates.length})
        </button>
        {canReadPayments && (
          <button
            type="button"
            className={tab === 'earnings' ? 'active' : ''}
            onClick={() => {
              setTab('earnings');
            }}
          >
            Earnings & Payments ({earnings.length})
          </button>
        )}
      </div>

      <AlertBanner kind="error" message={error} />
      <AlertBanner kind="success" message={success} />

      {tab === 'artisans' && canWriteArtisans && (
        <form
          className="card"
          onSubmit={(e) => {
            void handleCreateArtisan(e);
          }}
        >
          <h3 style={{ marginTop: 0 }}>Register New Artisan</h3>
          <div className="form-grid">
            <label className="field">
              Artisan Code *
              <input
                required
                placeholder="ART-MDR-03"
                value={artisanCode}
                onChange={(e) => {
                  setArtisanCode(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Full Name *
              <input
                required
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Artisan Cluster *
              <select
                required
                value={clusterId}
                onChange={(e) => {
                  setClusterId(e.target.value);
                }}
              >
                <option value="">Select cluster...</option>
                {clusters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button type="submit" className="btn" disabled={submitting || !clusterId}>
            Register Artisan
          </button>
        </form>
      )}

      {tab === 'attendance' && canWriteArtisans && (
        <form
          className="card"
          onSubmit={(e) => {
            void handleRecordAttendance(e);
          }}
        >
          <h3 style={{ marginTop: 0 }}>Record Daily Attendance</h3>
          <div className="form-grid">
            <label className="field">
              Artisan *
              <select
                required
                value={attArtisanId}
                onChange={(e) => {
                  setAttArtisanId(e.target.value);
                }}
              >
                <option value="">Select artisan...</option>
                {artisans.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.artisanCode} — {a.fullName}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Date *
              <input
                type="date"
                required
                value={attDate}
                onChange={(e) => {
                  setAttDate(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Status *
              <select
                value={attStatus}
                onChange={(e) => {
                  setAttStatus(e.target.value as 'PRESENT' | 'ABSENT' | 'HALF_DAY' | 'LEAVE');
                }}
              >
                <option value="PRESENT">PRESENT</option>
                <option value="HALF_DAY">HALF_DAY</option>
                <option value="ABSENT">ABSENT</option>
                <option value="LEAVE">LEAVE</option>
              </select>
            </label>
            <label className="field">
              Notes
              <input
                value={attNotes}
                onChange={(e) => {
                  setAttNotes(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn" disabled={submitting || !attArtisanId}>
            Record Attendance
          </button>
        </form>
      )}

      {tab === 'rates' && canWritePayments && (
        <form
          className="card"
          onSubmit={(e) => {
            void handleCreateWorkRate(e);
          }}
        >
          <h3 style={{ marginTop: 0 }}>Create Effective-Dated Work Rate</h3>
          <div className="form-grid">
            <label className="field">
              Cluster (Optional)
              <select
                value={rateClusterId}
                onChange={(e) => {
                  setRateClusterId(e.target.value);
                }}
              >
                <option value="">All Clusters (Default Rate)</option>
                {clusters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </label>
            {canReadOrders && (
              <label className="field">
                Product (Optional)
                <select
                  value={rateProductId}
                  onChange={(e) => {
                    setRateProductId(e.target.value);
                  }}
                >
                  <option value="">All Products</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="field">
              Rate Basis *
              <select
                value={rateBasis}
                onChange={(e) => {
                  setRateBasis(e.target.value as 'PER_UNIT' | 'PER_HOUR' | 'PER_DAY');
                }}
              >
                <option value="PER_UNIT">PER_UNIT</option>
                <option value="PER_HOUR">PER_HOUR</option>
                <option value="PER_DAY">PER_DAY</option>
              </select>
            </label>
            <label className="field">
              Amount (INR) *
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={rateAmount}
                onChange={(e) => {
                  setRateAmount(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Effective From *
              <input
                type="date"
                required
                value={rateEffectiveFrom}
                onChange={(e) => {
                  setRateEffectiveFrom(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn" disabled={submitting}>
            Save Work Rate
          </button>
        </form>
      )}

      {tab === 'earnings' && canWritePayments && (
        <div className="grid-two">
          <form
            className="card"
            onSubmit={(e) => {
              void handleCreateEarning(e);
            }}
          >
            <h3 style={{ marginTop: 0 }}>Calculate & Record Earning</h3>
            <div className="form-grid">
              <label className="field">
                Artisan *
                <select
                  required
                  value={earnArtisanId}
                  onChange={(e) => {
                    setEarnArtisanId(e.target.value);
                    setEarnWorkLogId('');
                  }}
                >
                  <option value="">Select artisan...</option>
                  {artisans.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.artisanCode} — {a.fullName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Work Rate *
                <select
                  required
                  value={earnRateId}
                  onChange={(e) => {
                    setEarnRateId(e.target.value);
                  }}
                >
                  <option value="">Select work rate...</option>
                  {workRates.map((r) => (
                    <option key={r.id} value={r.id}>
                      {formatInr(r.rateAmount)} / {r.rateBasis}
                      {r.product ? ` — ${r.product.name}` : ''}
                      {r.cluster ? ` (${r.cluster.code})` : ''}
                    </option>
                  ))}
                </select>
              </label>
              {canReadProduction && (
                <label className="field">
                  Link Work Log (Optional)
                  <select
                    value={earnWorkLogId}
                    onChange={(e) => {
                      setEarnWorkLogId(e.target.value);
                      const wl = workLogs.find((w) => w.id === e.target.value);
                      if (wl) setEarnUnits(wl.quantityCompleted);
                    }}
                  >
                    <option value="">Standalone calculation</option>
                    {workLogs
                      .filter((wl) => !earnArtisanId || wl.artisan.id === earnArtisanId)
                      .map((wl) => (
                        <option key={wl.id} value={wl.id}>
                          {wl.productionBatch.batchNumber} — {wl.quantityCompleted} units on{' '}
                          {wl.workDate.slice(0, 10)}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              <label className="field">
                Quantity / Units *
                <input
                  type="number"
                  min="0.001"
                  step="0.001"
                  required
                  value={earnUnits}
                  onChange={(e) => {
                    setEarnUnits(e.target.value);
                  }}
                />
              </label>
              <label className="field">
                Earned Date *
                <input
                  type="date"
                  required
                  value={earnDate}
                  onChange={(e) => {
                    setEarnDate(e.target.value);
                  }}
                />
              </label>
            </div>
            <button
              type="submit"
              className="btn"
              disabled={submitting || !earnArtisanId || !earnRateId}
            >
              Record Earning
            </button>
          </form>

          <form
            className="card"
            onSubmit={(e) => {
              void handleCreatePayment(e);
            }}
          >
            <div className="card-header-row">
              <h3>Settle Artisan Payment</h3>
              <strong>Selected: {formatInr(selectedPayoutTotal)}</strong>
            </div>
            <div className="form-grid">
              <label className="field">
                Payment Reference *
                <input
                  required
                  value={payReference}
                  onChange={(e) => {
                    setPayReference(e.target.value);
                  }}
                />
              </label>
              <label className="field">
                Artisan *
                <select
                  required
                  value={payArtisanId}
                  onChange={(e) => {
                    setPayArtisanId(e.target.value);
                    setSelectedEarningIds([]);
                  }}
                >
                  <option value="">Select artisan...</option>
                  {artisans.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.artisanCode} — {a.fullName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Settlement Notes
                <input
                  placeholder="NEFT / UPI / Cash voucher note"
                  value={payNotes}
                  onChange={(e) => {
                    setPayNotes(e.target.value);
                  }}
                />
              </label>
            </div>

            <div style={{ marginBottom: '0.9rem' }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                Select Unpaid Earnings to Settle *
              </div>
              {eligibleEarningsForPay.length === 0 ? (
                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                  No unpaid, unlinked earnings available for the selected artisan.
                </p>
              ) : (
                <div className="checkbox-list">
                  {eligibleEarningsForPay.map((e) => {
                    const checked = selectedEarningIds.includes(e.id);
                    return (
                      <div key={e.id} className="checkbox-item">
                        <label>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setSelectedEarningIds((prev) =>
                                checked ? prev.filter((id) => id !== e.id) : [...prev, e.id],
                              );
                            }}
                          />
                          <span>
                            {e.earnedDate.slice(0, 10)} • {e.quantityOrUnits} units @{' '}
                            {formatInr(e.appliedRateAmount)}
                          </span>
                        </label>
                        <span>
                          <StatusBadge status={e.status} />{' '}
                          <strong>{formatInr(e.grossAmount)}</strong>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="submit"
              className="btn"
              disabled={submitting || !payArtisanId || selectedEarningIds.length === 0}
            >
              Settle & Mark Paid
            </button>
          </form>
        </div>
      )}

      {tab === 'artisans' && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Artisans & Cluster Roster</h2>
          <DataTable
            columns={[
              {
                key: 'code',
                header: 'Artisan Code',
                render: (r) => <strong>{r.artisanCode}</strong>,
              },
              { key: 'name', header: 'Name', render: (r) => r.fullName },
              {
                key: 'cluster',
                header: 'Cluster',
                render: (r) => (r.cluster ? `${r.cluster.code} — ${r.cluster.name}` : '-'),
              },
              {
                key: 'status',
                header: 'Status',
                render: (r) => <StatusBadge status={r.isActive ? 'ACTIVE' : 'INACTIVE'} />,
              },
            ]}
            rows={artisans}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
          />
        </div>
      )}

      {tab === 'attendance' && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Cluster Attendance Ledger</h2>
          <DataTable
            columns={[
              { key: 'date', header: 'Date', render: (r) => r.attendanceDate.slice(0, 10) },
              {
                key: 'art',
                header: 'Artisan',
                render: (r) => `${r.artisan.artisanCode} — ${r.artisan.fullName}`,
              },
              {
                key: 'cl',
                header: 'Cluster',
                render: (r) => `${r.cluster.code} — ${r.cluster.name}`,
              },
              { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
              { key: 'notes', header: 'Notes', render: (r) => r.notes ?? '-' },
            ]}
            rows={attendance}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
          />
        </div>
      )}

      {tab === 'rates' && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Active Piece & Time Work Rates</h2>
          <DataTable
            columns={[
              {
                key: 'basis',
                header: 'Basis',
                render: (r) => <StatusBadge status={r.rateBasis} />,
              },
              {
                key: 'amt',
                header: 'Rate',
                render: (r) => <strong>{formatInr(r.rateAmount)}</strong>,
              },
              {
                key: 'prod',
                header: 'Product',
                render: (r) =>
                  r.product ? `${r.product.sku} — ${r.product.name}` : 'All Products',
              },
              {
                key: 'cl',
                header: 'Cluster',
                render: (r) =>
                  r.cluster ? `${r.cluster.code} — ${r.cluster.name}` : 'All Clusters',
              },
              {
                key: 'from',
                header: 'Effective From',
                render: (r) => r.effectiveFrom.slice(0, 10),
              },
              {
                key: 'active',
                header: 'Active',
                render: (r) => <StatusBadge status={r.isActive ? 'ACTIVE' : 'INACTIVE'} />,
              },
            ]}
            rows={workRates}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
          />
        </div>
      )}

      {tab === 'earnings' && canReadPayments && (
        <>
          <div className="card">
            <h2 style={{ marginTop: 0 }}>Artisan Earnings Ledger</h2>
            <DataTable
              columns={[
                { key: 'date', header: 'Earned Date', render: (r) => r.earnedDate.slice(0, 10) },
                {
                  key: 'art',
                  header: 'Artisan',
                  render: (r) => `${r.artisan.artisanCode} — ${r.artisan.fullName}`,
                },
                { key: 'units', header: 'Units', render: (r) => r.quantityOrUnits },
                { key: 'rate', header: 'Rate', render: (r) => formatInr(r.appliedRateAmount) },
                {
                  key: 'gross',
                  header: 'Gross',
                  render: (r) => <strong>{formatInr(r.grossAmount)}</strong>,
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (r) => <StatusBadge status={r.status} />,
                },
                {
                  key: 'pay',
                  header: 'Payment Ref',
                  render: (r) => r.payment?.paymentReference ?? '-',
                },
                ...(canWritePayments
                  ? [
                      {
                        key: 'act',
                        header: 'Action',
                        render: (r: EarningRow) =>
                          r.status === 'PENDING' ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                void handleApproveEarning(r.id);
                              }}
                            >
                              Approve
                            </button>
                          ) : (
                            '-'
                          ),
                      },
                    ]
                  : []),
              ]}
              rows={earnings}
              rowKey={(r) => r.id}
              loading={loading}
              error={null}
            />
          </div>

          <div className="card">
            <h2 style={{ marginTop: 0 }}>Payment Settlements History</h2>
            <DataTable
              columns={[
                {
                  key: 'ref',
                  header: 'Payment Ref',
                  render: (r) => <strong>{r.paymentReference}</strong>,
                },
                {
                  key: 'art',
                  header: 'Artisan',
                  render: (r) => `${r.artisan.artisanCode} — ${r.artisan.fullName}`,
                },
                { key: 'items', header: 'Earnings', render: (r) => r.earnings.length },
                {
                  key: 'amt',
                  header: 'Total',
                  render: (r) => <strong>{formatInr(r.totalAmount)}</strong>,
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (r) => <StatusBadge status={r.status} />,
                },
                { key: 'paid', header: 'Paid At', render: (r) => r.paidAt?.slice(0, 10) ?? '-' },
                { key: 'notes', header: 'Notes', render: (r) => r.notes ?? '-' },
                ...(canWritePayments
                  ? [
                      {
                        key: 'proc',
                        header: 'Action',
                        render: (r: PaymentRow) =>
                          r.status === 'PENDING' ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                void handleProcessPendingPayment(r.id);
                              }}
                            >
                              Mark Paid
                            </button>
                          ) : (
                            'Settled'
                          ),
                      },
                    ]
                  : []),
              ]}
              rows={payments}
              rowKey={(r) => r.id}
              loading={loading}
              error={null}
            />
          </div>
        </>
      )}
    </div>
  );
}
