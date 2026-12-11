import { type SyntheticEvent, useCallback, useEffect, useState } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { downloadCsv, formatInr, suggestDocCode } from '../components/ui/csvExport.ts';
import { DataTable, type Column } from '../components/ui/DataTable.tsx';
import { Drawer } from '../components/ui/Drawer.tsx';
import {
  IconArtisans,
  IconCheck,
  IconDownload,
  IconPlus,
  IconPrinter,
  IconSearch,
} from '../components/ui/Icons.tsx';
import { KpiCard } from '../components/ui/KpiCard.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';

interface Artisan {
  id: string;
  artisanCode: string;
  fullName: string;
  isActive: boolean;
  cluster: { id: string; code: string; name: string };
}

interface AttendanceRecord {
  id: string;
  attendanceDate: string;
  status: string;
  notes: string | null;
  artisan: { artisanCode: string; fullName: string };
  cluster: { code: string; name: string };
}

interface WorkRate {
  id: string;
  rateBasis: string;
  rateAmount: string;
  effectiveFrom: string;
  isActive: boolean;
  cluster?: { code: string; name: string } | null;
  product?: { sku: string; name: string } | null;
}

interface ArtisanEarning {
  id: string;
  artisanId: string;
  quantityOrUnits: string;
  grossAmount: string;
  earnedDate: string;
  status: string;
  artisan: {
    id: string;
    artisanCode: string;
    fullName: string;
    cluster: { code: string; name: string };
  };
  workRate: { rateBasis: string; rateAmount: string };
  payment?: { paymentReference: string; status: string } | null;
}

interface PaymentRecord {
  id: string;
  paymentReference: string;
  totalAmount: string;
  status: string;
  paidAt: string | null;
  notes: string | null;
  artisan: {
    id: string;
    artisanCode: string;
    fullName: string;
    cluster: { code: string; name: string };
  };
  earnings: Array<{ id: string; grossAmount: string; earnedDate: string }>;
}

interface ClusterOpt {
  id: string;
  code: string;
  name: string;
}

interface ProductOpt {
  id: string;
  sku: string;
  name: string;
}

type PayrollTab = 'artisans' | 'attendance' | 'rates' | 'earnings' | 'payments';
type PayrollDrawer =
  | 'new-artisan'
  | 'new-attendance'
  | 'new-rate'
  | 'new-earning'
  | 'settle-payment'
  | 'print-slip'
  | null;

export function ArtisansPaymentsPage() {
  const { hasPermission } = useAuth();
  const canWriteArt = hasPermission('artisans:write');
  const canReadPay = hasPermission('payments:read');
  const canWritePay = hasPermission('payments:write');

  const [tab, setTab] = useState<PayrollTab>('artisans');
  const [drawer, setDrawer] = useState<PayrollDrawer>(null);
  const [slipPayment, setSlipPayment] = useState<PaymentRecord | null>(null);

  const [artisans, setArtisans] = useState<Artisan[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [workRates, setWorkRates] = useState<WorkRate[]>([]);
  const [earnings, setEarnings] = useState<ArtisanEarning[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [clusters, setClusters] = useState<ClusterOpt[]>([]);
  const [products, setProducts] = useState<ProductOpt[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');

  // Form states inside drawers
  const [artCode, setArtCode] = useState(() => suggestDocCode('ART'));
  const [artName, setArtName] = useState('');
  const [artClusterId, setArtClusterId] = useState('');

  const [attArtisanId, setAttArtisanId] = useState('');
  const [attDate, setAttDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [attStatus, setAttStatus] = useState<'PRESENT' | 'HALF_DAY' | 'ABSENT' | 'LEAVE'>(
    'PRESENT',
  );

  const [rateBasis, setRateBasis] = useState<'PER_UNIT' | 'PER_HOUR' | 'PER_DAY'>('PER_UNIT');
  const [rateAmount, setRateAmount] = useState('45');
  const [rateClusterId, setRateClusterId] = useState('');
  const [rateProductId, setRateProductId] = useState('');
  const [rateFrom, setRateFrom] = useState(() => new Date().toISOString().slice(0, 10));

  const [earnArtisanId, setEarnArtisanId] = useState('');
  const [earnRateId, setEarnRateId] = useState('');
  const [earnQty, setEarnQty] = useState('15');
  const [earnDate, setEarnDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [payRef, setPayRef] = useState(() => suggestDocCode('PAY'));
  const [payArtisanId, setPayArtisanId] = useState('');
  const [selectedEarningIds, setSelectedEarningIds] = useState<string[]>([]);
  const [payNotes, setPayNotes] = useState('');

  const fetchAll = useCallback(async () => {
    const [aRes, attRes, wrRes, cRes, pRes, earnRes, payRes] = await Promise.all([
      apiRequest<Artisan[]>('/api/v1/artisans?pageSize=100'),
      apiRequest<AttendanceRecord[]>('/api/v1/artisans/attendance?pageSize=100'),
      apiRequest<WorkRate[]>('/api/v1/artisans/work-rates?pageSize=100'),
      apiRequest<ClusterOpt[]>('/api/v1/org/clusters'),
      apiRequest<ProductOpt[]>('/api/v1/products?pageSize=100').catch(() => ({
        data: [] as ProductOpt[],
      })),
      canReadPay
        ? apiRequest<ArtisanEarning[]>('/api/v1/artisans/earnings?pageSize=100')
        : Promise.resolve({ data: [] as ArtisanEarning[] }),
      canReadPay
        ? apiRequest<PaymentRecord[]>('/api/v1/artisans/payments?pageSize=100')
        : Promise.resolve({ data: [] as PaymentRecord[] }),
    ]);

    return {
      artisans: aRes.data,
      attendance: attRes.data,
      workRates: wrRes.data,
      clusters: cRes.data,
      products: pRes.data,
      earnings: earnRes.data,
      payments: payRes.data,
    };
  }, [canReadPay]);

  const applyBundle = useCallback(
    (bundle: {
      artisans: Artisan[];
      attendance: AttendanceRecord[];
      workRates: WorkRate[];
      clusters: ClusterOpt[];
      products: ProductOpt[];
      earnings: ArtisanEarning[];
      payments: PaymentRecord[];
    }) => {
      setArtisans(bundle.artisans);
      setAttendance(bundle.attendance);
      setWorkRates(bundle.workRates);
      setClusters(bundle.clusters);
      setProducts(bundle.products);
      setEarnings(bundle.earnings);
      setPayments(bundle.payments);

      setArtClusterId((prev) => prev || bundle.clusters[0]?.id || '');
      setRateClusterId((prev) => prev || bundle.clusters[0]?.id || '');
      setAttArtisanId((prev) => prev || bundle.artisans[0]?.id || '');
      setEarnArtisanId((prev) => prev || bundle.artisans[0]?.id || '');
      setPayArtisanId((prev) => prev || bundle.artisans[0]?.id || '');
      setEarnRateId((prev) => prev || bundle.workRates[0]?.id || '');
    },
    [],
  );

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      applyBundle(await fetchAll());
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load artisan records.');
    } finally {
      setLoading(false);
    }
  }, [applyBundle, fetchAll]);

  useEffect(() => {
    let cancelled = false;
    async function run(): Promise<void> {
      try {
        const bundle = await fetchAll();
        if (!cancelled) {
          applyBundle(bundle);
          setError(null);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof ApiClientError ? err.message : 'Failed to load artisan records.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [applyBundle, fetchAll]);

  async function handleCreateArtisan(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/artisans', {
        method: 'POST',
        body: JSON.stringify({
          artisanCode: artCode,
          fullName: artName,
          clusterId: artClusterId,
        }),
      });
      setArtCode(suggestDocCode('ART'));
      setArtName('');
      setDrawer(null);
      setFeedback('Craftsperson registered cleanly.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to register artisan.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordAttendance(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/artisans/attendance', {
        method: 'POST',
        body: JSON.stringify({
          artisanId: attArtisanId,
          attendanceDate: attDate,
          status: attStatus,
        }),
      });
      setDrawer(null);
      setFeedback('Attendance recorded cleanly.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to mark attendance.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateWorkRate(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/artisans/work-rates', {
        method: 'POST',
        body: JSON.stringify({
          clusterId: rateClusterId || undefined,
          productId: rateProductId || undefined,
          rateBasis,
          rateAmount,
          effectiveFrom: rateFrom,
        }),
      });
      setDrawer(null);
      setFeedback('Piece-rate compensation rule published.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create work rate.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateEarning(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/artisans/earnings', {
        method: 'POST',
        body: JSON.stringify({
          artisanId: earnArtisanId,
          workRateId: earnRateId,
          quantityOrUnits: earnQty,
          earnedDate: earnDate,
        }),
      });
      setDrawer(null);
      setFeedback('Artisan earning entry accrued.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create earning.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApproveEarning(id: string): Promise<void> {
    setError(null);
    try {
      await apiRequest(`/api/v1/artisans/earnings/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'APPROVED' }),
      });
      setFeedback('Artisan earning approved for disbursement.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to approve earning.');
    }
  }

  async function handleCreatePayment(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    if (selectedEarningIds.length === 0) {
      setError('Select at least one approved or pending earning to settle.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/artisans/payments', {
        method: 'POST',
        body: JSON.stringify({
          paymentReference: payRef,
          artisanId: payArtisanId,
          earningIds: selectedEarningIds,
          notes: payNotes || undefined,
        }),
      });
      setPayRef(suggestDocCode('PAY'));
      setSelectedEarningIds([]);
      setPayNotes('');
      setDrawer(null);
      setFeedback('Artisan wage payout processed cleanly.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to process payout.');
    } finally {
      setSubmitting(false);
    }
  }

  const normalizedSearch = searchTerm.trim().toLowerCase();
  const filteredArtisans = artisans.filter(
    (a) =>
      !normalizedSearch ||
      a.fullName.toLowerCase().includes(normalizedSearch) ||
      a.artisanCode.toLowerCase().includes(normalizedSearch) ||
      a.cluster.name.toLowerCase().includes(normalizedSearch),
  );

  const unpaidEarnings = earnings.filter((e) => e.status === 'PENDING' || e.status === 'APPROVED');
  const unpaidTotal = unpaidEarnings.reduce((s, e) => s + Number(e.grossAmount), 0);
  const paidTotal = payments
    .filter((p) => p.status === 'PROCESSED')
    .reduce((s, p) => s + Number(p.totalAmount), 0);

  const payableForSelectedArtisan = unpaidEarnings.filter((e) => e.artisanId === payArtisanId);

  const artisanColumns: Column<Artisan>[] = [
    {
      key: 'code',
      header: 'Code',
      render: (a) => <strong className="mono">{a.artisanCode}</strong>,
    },
    { key: 'name', header: 'Craftsperson', render: (a) => <strong>{a.fullName}</strong> },
    {
      key: 'cluster',
      header: 'Assigned Hub',
      render: (a) => (
        <div>
          <span>{a.cluster.name}</span>
          <span className="cell-sub mono">{a.cluster.code}</span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (a) => <StatusBadge status={a.isActive ? 'ACTIVE' : 'INACTIVE'} />,
    },
  ];

  const attendanceColumns: Column<AttendanceRecord>[] = [
    {
      key: 'date',
      header: 'Date',
      render: (r) => new Date(r.attendanceDate).toLocaleDateString(),
    },
    {
      key: 'art',
      header: 'Craftsperson',
      render: (r) => (
        <div>
          <span className="cell-title">{r.artisan.fullName}</span>
          <span className="cell-sub mono">{r.artisan.artisanCode}</span>
        </div>
      ),
    },
    { key: 'cluster', header: 'Hub', render: (r) => r.cluster.name },
    { key: 'status', header: 'Attendance', render: (r) => <StatusBadge status={r.status} /> },
  ];

  const rateColumns: Column<WorkRate>[] = [
    { key: 'basis', header: 'Basis', render: (r) => <StatusBadge status={r.rateBasis} /> },
    {
      key: 'amt',
      header: 'Rate (INR)',
      render: (r) => <strong className="mono">{formatInr(r.rateAmount)}</strong>,
    },
    { key: 'cluster', header: 'Cluster Scope', render: (r) => r.cluster?.name ?? 'All Hubs' },
    { key: 'prod', header: 'SKU Scope', render: (r) => r.product?.name ?? 'All Products' },
    {
      key: 'eff',
      header: 'Effective From',
      render: (r) => new Date(r.effectiveFrom).toLocaleDateString(),
    },
  ];

  const earningColumns: Column<ArtisanEarning>[] = [
    {
      key: 'date',
      header: 'Earned Date',
      render: (e) => new Date(e.earnedDate).toLocaleDateString(),
    },
    {
      key: 'art',
      header: 'Craftsperson',
      render: (e) => (
        <div>
          <span className="cell-title">{e.artisan.fullName}</span>
          <span className="cell-sub mono">{e.artisan.cluster.name}</span>
        </div>
      ),
    },
    {
      key: 'units',
      header: 'Units / Rate',
      render: (e) => (
        <span className="mono">
          {e.quantityOrUnits} × {formatInr(e.workRate.rateAmount)} ({e.workRate.rateBasis})
        </span>
      ),
    },
    {
      key: 'gross',
      header: 'Gross Earning',
      render: (e) => <strong className="mono">{formatInr(e.grossAmount)}</strong>,
    },
    { key: 'status', header: 'Status', render: (e) => <StatusBadge status={e.status} /> },
    {
      key: 'act',
      header: 'Actions',
      render: (e) =>
        canWritePay && e.status === 'PENDING' ? (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              void handleApproveEarning(e.id);
            }}
          >
            <IconCheck size={13} /> Approve
          </button>
        ) : e.payment ? (
          <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
            {e.payment.paymentReference}
          </span>
        ) : null,
    },
  ];

  const paymentColumns: Column<PaymentRecord>[] = [
    {
      key: 'ref',
      header: 'Payout Ref',
      render: (p) => <strong className="mono">{p.paymentReference}</strong>,
    },
    {
      key: 'art',
      header: 'Recipient Artisan',
      render: (p) => (
        <div>
          <span className="cell-title">{p.artisan.fullName}</span>
          <span className="cell-sub mono">{p.artisan.cluster.name}</span>
        </div>
      ),
    },
    { key: 'cnt', header: 'Earning Lines', render: (p) => `${String(p.earnings.length)} lines` },
    {
      key: 'amt',
      header: 'Total Disbursed',
      render: (p) => <strong className="mono">{formatInr(p.totalAmount)}</strong>,
    },
    { key: 'status', header: 'Status', render: (p) => <StatusBadge status={p.status} /> },
    {
      key: 'slip',
      header: 'Payslip',
      render: (p) => (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setSlipPayment(p);
            setDrawer('print-slip');
          }}
        >
          <IconPrinter size={13} /> Print Slip
        </button>
      ),
    },
  ];

  return (
    <div>
      <div className="page-head">
        <div>
          <span className="page-eyebrow">
            <IconArtisans size={12} /> Craftsperson Welfare &amp; Payroll
          </span>
          <h1>Artisans, Attendance &amp; Wage Settlements</h1>
          <p className="page-subtitle">
            Manage cluster artisan rosters, daily attendance, piece rates, approved earnings, and
            printable payout slips.
          </p>
        </div>

        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              downloadCsv(
                'kottravai-artisan-roster.csv',
                ['Code', 'Full Name', 'Cluster', 'Status'],
                filteredArtisans.map((a) => [
                  a.artisanCode,
                  a.fullName,
                  a.cluster.name,
                  a.isActive ? 'ACTIVE' : 'INACTIVE',
                ]),
              );
            }}
          >
            <IconDownload size={15} /> Roster CSV
          </button>
          {canWriteArt && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setDrawer('new-attendance');
                }}
              >
                Mark Attendance
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setDrawer('new-artisan');
                }}
              >
                <IconPlus size={15} /> Artisan
              </button>
            </>
          )}
          {canWritePay && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setDrawer('new-rate');
                }}
              >
                <IconPlus size={15} /> Work Rate
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setDrawer('new-earning');
                }}
              >
                <IconPlus size={15} /> Accrue Wage
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setDrawer('settle-payment');
                }}
              >
                <IconCheck size={15} /> Settle Payout
              </button>
            </>
          )}
        </div>
      </div>

      <AlertBanner kind="error" message={error} />
      <AlertBanner kind="success" message={feedback} />

      <div className="kpi-grid">
        <KpiCard
          label="Active Craft Artisans"
          tone="brand"
          icon={<IconArtisans size={16} />}
          value={artisans.filter((a) => a.isActive).length}
          sub={`${String(artisans.length)} enrolled across clusters`}
        />
        <KpiCard
          label="Recent Attendance Entries"
          value={attendance.length}
          sub={`${String(attendance.filter((a) => a.status === 'PRESENT').length)} present logs`}
        />
        {canReadPay && (
          <>
            <KpiCard
              label="Unpaid Earnings Pool"
              tone={unpaidTotal > 0 ? 'warning' : 'success'}
              value={formatInr(unpaidTotal)}
              sub={`${String(unpaidEarnings.length)} lines pending or approved`}
            />
            <KpiCard
              label="Total Wages Settled"
              tone="success"
              value={formatInr(paidTotal)}
              sub={`${String(payments.length)} payout records`}
            />
          </>
        )}
      </div>

      <div className="pill-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'artisans'}
          className={`pill-tab ${tab === 'artisans' ? 'active' : ''}`}
          onClick={() => {
            setTab('artisans');
          }}
        >
          Artisans <span className="pill-count">{artisans.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'attendance'}
          className={`pill-tab ${tab === 'attendance' ? 'active' : ''}`}
          onClick={() => {
            setTab('attendance');
          }}
        >
          Attendance <span className="pill-count">{attendance.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'rates'}
          className={`pill-tab ${tab === 'rates' ? 'active' : ''}`}
          onClick={() => {
            setTab('rates');
          }}
        >
          Piece Rates <span className="pill-count">{workRates.length}</span>
        </button>
        {canReadPay && (
          <>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'earnings'}
              className={`pill-tab ${tab === 'earnings' ? 'active' : ''}`}
              onClick={() => {
                setTab('earnings');
              }}
            >
              Earnings <span className="pill-count">{earnings.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'payments'}
              className={`pill-tab ${tab === 'payments' ? 'active' : ''}`}
              onClick={() => {
                setTab('payments');
              }}
            >
              Payout Slips <span className="pill-count">{payments.length}</span>
            </button>
          </>
        )}
      </div>

      <section className="panel">
        <div className="filter-toolbar">
          <div className="filter-toolbar-left">
            <div className="input-icon-wrap">
              <IconSearch size={15} />
              <input
                type="search"
                aria-label="Filter artisan records"
                placeholder="Search artisan name, code, or hub..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                }}
              />
            </div>
          </div>
        </div>

        {tab === 'artisans' && (
          <DataTable
            columns={artisanColumns}
            rows={filteredArtisans}
            rowKey={(a) => a.id}
            loading={loading}
            error={null}
            emptyMessage="No artisan records found."
          />
        )}
        {tab === 'attendance' && (
          <DataTable
            columns={attendanceColumns}
            rows={attendance}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
            emptyMessage="No attendance records logged yet."
          />
        )}
        {tab === 'rates' && (
          <DataTable
            columns={rateColumns}
            rows={workRates}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
            emptyMessage="No work rates configured yet."
          />
        )}
        {tab === 'earnings' && canReadPay && (
          <DataTable
            columns={earningColumns}
            rows={earnings}
            rowKey={(e) => e.id}
            loading={loading}
            error={null}
            emptyMessage="No artisan earnings accrued yet."
          />
        )}
        {tab === 'payments' && canReadPay && (
          <DataTable
            columns={paymentColumns}
            rows={payments}
            rowKey={(p) => p.id}
            loading={loading}
            error={null}
            emptyMessage="No payouts processed yet."
          />
        )}
      </section>

      {/* Drawer: Register Artisan */}
      <Drawer
        open={drawer === 'new-artisan'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Enroll Craftsperson"
        subtitle="Assign a unique craft ID and manufacturing hub."
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setDrawer(null);
              }}
            >
              Cancel
            </button>
            <button type="submit" form="art-form" className="btn" disabled={submitting}>
              {submitting ? 'Enrolling...' : 'Enroll Artisan'}
            </button>
          </>
        }
      >
        <form
          id="art-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleCreateArtisan(e);
          }}
        >
          <div>
            <label htmlFor="a-code">Artisan Code</label>
            <input
              id="a-code"
              className="mono"
              required
              value={artCode}
              onChange={(e) => {
                setArtCode(e.target.value);
              }}
            />
          </div>
          <div>
            <label htmlFor="a-name">Full Name</label>
            <input
              id="a-name"
              required
              value={artName}
              onChange={(e) => {
                setArtName(e.target.value);
              }}
            />
          </div>
          <div>
            <label htmlFor="a-cl">Craft Cluster</label>
            <select
              id="a-cl"
              required
              value={artClusterId}
              onChange={(e) => {
                setArtClusterId(e.target.value);
              }}
            >
              {clusters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>
        </form>
      </Drawer>

      {/* Drawer: Record Attendance */}
      <Drawer
        open={drawer === 'new-attendance'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Record Workshop Attendance"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setDrawer(null);
              }}
            >
              Cancel
            </button>
            <button type="submit" form="att-form" className="btn" disabled={submitting}>
              {submitting ? 'Saving...' : 'Mark Attendance'}
            </button>
          </>
        }
      >
        <form
          id="att-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleRecordAttendance(e);
          }}
        >
          <div>
            <label htmlFor="att-art">Artisan</label>
            <select
              id="att-art"
              required
              value={attArtisanId}
              onChange={(e) => {
                setAttArtisanId(e.target.value);
              }}
            >
              {artisans.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.fullName} ({a.artisanCode})
                </option>
              ))}
            </select>
          </div>
          <div className="form-grid">
            <div>
              <label htmlFor="att-date">Date</label>
              <input
                id="att-date"
                type="date"
                required
                value={attDate}
                onChange={(e) => {
                  setAttDate(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="att-st">Status</label>
              <select
                id="att-st"
                value={attStatus}
                onChange={(e) => {
                  setAttStatus(e.target.value as 'PRESENT' | 'HALF_DAY' | 'ABSENT' | 'LEAVE');
                }}
              >
                <option value="PRESENT">PRESENT</option>
                <option value="HALF_DAY">HALF_DAY</option>
                <option value="ABSENT">ABSENT</option>
                <option value="LEAVE">LEAVE</option>
              </select>
            </div>
          </div>
        </form>
      </Drawer>

      {/* Drawer: Create Work Rate */}
      <Drawer
        open={drawer === 'new-rate'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Define Piece-Rate Compensation"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setDrawer(null);
              }}
            >
              Cancel
            </button>
            <button type="submit" form="rate-form" className="btn" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Rate'}
            </button>
          </>
        }
      >
        <form
          id="rate-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleCreateWorkRate(e);
          }}
        >
          <div className="form-grid">
            <div>
              <label htmlFor="wr-basis">Rate Basis</label>
              <select
                id="wr-basis"
                value={rateBasis}
                onChange={(e) => {
                  setRateBasis(e.target.value as 'PER_UNIT' | 'PER_HOUR' | 'PER_DAY');
                }}
              >
                <option value="PER_UNIT">PER_UNIT</option>
                <option value="PER_HOUR">PER_HOUR</option>
                <option value="PER_DAY">PER_DAY</option>
              </select>
            </div>
            <div>
              <label htmlFor="wr-amt">Rate Amount (INR)</label>
              <input
                id="wr-amt"
                type="number"
                step="0.5"
                min="1"
                required
                value={rateAmount}
                onChange={(e) => {
                  setRateAmount(e.target.value);
                }}
              />
            </div>
          </div>
          <div>
            <label htmlFor="wr-cl">Cluster Hub</label>
            <select
              id="wr-cl"
              value={rateClusterId}
              onChange={(e) => {
                setRateClusterId(e.target.value);
              }}
            >
              <option value="">All Clusters</option>
              {clusters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="wr-prod">Product SKU (Optional)</label>
            <select
              id="wr-prod"
              value={rateProductId}
              onChange={(e) => {
                setRateProductId(e.target.value);
              }}
            >
              <option value="">All Craft Products</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="wr-from">Effective From</label>
            <input
              id="wr-from"
              type="date"
              required
              value={rateFrom}
              onChange={(e) => {
                setRateFrom(e.target.value);
              }}
            />
          </div>
        </form>
      </Drawer>

      {/* Drawer: Accrue Earning */}
      <Drawer
        open={drawer === 'new-earning'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Accrue Artisan Wage Earning"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setDrawer(null);
              }}
            >
              Cancel
            </button>
            <button type="submit" form="earn-form" className="btn" disabled={submitting}>
              {submitting ? 'Accruing...' : 'Record Earning'}
            </button>
          </>
        }
      >
        <form
          id="earn-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleCreateEarning(e);
          }}
        >
          <div>
            <label htmlFor="er-art">Artisan</label>
            <select
              id="er-art"
              required
              value={earnArtisanId}
              onChange={(e) => {
                setEarnArtisanId(e.target.value);
              }}
            >
              {artisans.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.fullName} ({a.artisanCode})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="er-rate">Applicable Work Rate</label>
            <select
              id="er-rate"
              required
              value={earnRateId}
              onChange={(e) => {
                setEarnRateId(e.target.value);
              }}
            >
              {workRates.map((r) => (
                <option key={r.id} value={r.id}>
                  {formatInr(r.rateAmount)} {r.rateBasis} ·{' '}
                  {r.product?.name ?? r.cluster?.name ?? 'General'}
                </option>
              ))}
            </select>
          </div>
          <div className="form-grid">
            <div>
              <label htmlFor="er-qty">Units / Hours Completed</label>
              <input
                id="er-qty"
                type="number"
                step="0.5"
                min="0.5"
                required
                value={earnQty}
                onChange={(e) => {
                  setEarnQty(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="er-date">Earned Date</label>
              <input
                id="er-date"
                type="date"
                required
                value={earnDate}
                onChange={(e) => {
                  setEarnDate(e.target.value);
                }}
              />
            </div>
          </div>
        </form>
      </Drawer>

      {/* Drawer: Settle Payment */}
      <Drawer
        open={drawer === 'settle-payment'}
        onClose={() => {
          setDrawer(null);
        }}
        size="lg"
        title="Disburse Artisan Wage Payout"
        subtitle="Select an artisan and check payable earning entries to settle."
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setDrawer(null);
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="pay-form"
              className="btn"
              disabled={submitting || selectedEarningIds.length === 0}
            >
              {submitting
                ? 'Settling...'
                : `Settle ${String(selectedEarningIds.length)} Earning(s)`}
            </button>
          </>
        }
      >
        <form
          id="pay-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleCreatePayment(e);
          }}
        >
          <div className="form-grid">
            <div>
              <label htmlFor="pay-ref">Payment Reference</label>
              <input
                id="pay-ref"
                className="mono"
                required
                value={payRef}
                onChange={(e) => {
                  setPayRef(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="pay-art">Craftsperson</label>
              <select
                id="pay-art"
                required
                value={payArtisanId}
                onChange={(e) => {
                  setPayArtisanId(e.target.value);
                  setSelectedEarningIds([]);
                }}
              >
                {artisans.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.fullName} ({a.artisanCode})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="form-section-title">Unpaid Earnings ({payableForSelectedArtisan.length})</p>

          {payableForSelectedArtisan.length === 0 ? (
            <p className="muted" style={{ fontSize: '0.86rem' }}>
              No unpaid earning entries found for this craftsperson.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {payableForSelectedArtisan.map((item) => {
                const checked = selectedEarningIds.includes(item.id);
                return (
                  <label
                    key={item.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.65rem 0.8rem',
                      borderRadius: 10,
                      border: '1px solid var(--border)',
                      background: checked ? 'var(--brand-light)' : '#fcfaf6',
                      marginBottom: 0,
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setSelectedEarningIds((prev) =>
                            e.target.checked
                              ? [...prev, item.id]
                              : prev.filter((id) => id !== item.id),
                          );
                        }}
                      />
                      <span>
                        <strong>{new Date(item.earnedDate).toLocaleDateString()}</strong> ·{' '}
                        {item.quantityOrUnits} units ({item.status})
                      </span>
                    </span>
                    <strong className="mono">{formatInr(item.grossAmount)}</strong>
                  </label>
                );
              })}
            </div>
          )}

          <div>
            <label htmlFor="pay-notes">Bank / UPI / Cash Voucher Notes</label>
            <input
              id="pay-notes"
              value={payNotes}
              onChange={(e) => {
                setPayNotes(e.target.value);
              }}
              placeholder="e.g., NEFT cluster settlement"
            />
          </div>
        </form>
      </Drawer>

      {/* Drawer: Printable Wage Payslip */}
      <Drawer
        open={drawer === 'print-slip' && slipPayment !== null}
        onClose={() => {
          setDrawer(null);
        }}
        size="lg"
        title="Artisan Wage Settlement Slip"
        footer={
          <button
            type="button"
            className="btn"
            onClick={() => {
              window.print();
            }}
          >
            <IconPrinter size={15} /> Print Payslip
          </button>
        }
      >
        {slipPayment && (
          <div className="slip-sheet">
            <div className="slip-header">
              <div>
                <strong style={{ fontSize: '1.1rem' }}>KOTTRAVAI ARTISAN WAGE VOUCHER</strong>
                <div className="cell-sub">{slipPayment.artisan.cluster.name}</div>
              </div>
              <StatusBadge status={slipPayment.status} />
            </div>

            <div className="slip-meta-grid">
              <div>
                <span className="kpi-label">Payment Ref</span>
                <div className="mono" style={{ fontWeight: 700 }}>
                  {slipPayment.paymentReference}
                </div>
              </div>
              <div>
                <span className="kpi-label">Artisan Name &amp; Code</span>
                <div style={{ fontWeight: 700 }}>
                  {slipPayment.artisan.fullName} ({slipPayment.artisan.artisanCode})
                </div>
              </div>
              <div>
                <span className="kpi-label">Settlement Date</span>
                <div>
                  {slipPayment.paidAt
                    ? new Date(slipPayment.paidAt).toLocaleDateString()
                    : 'Pending'}
                </div>
              </div>
              <div>
                <span className="kpi-label">Total Net Settled</span>
                <div className="mono" style={{ fontWeight: 800, fontSize: '1.1rem' }}>
                  {formatInr(slipPayment.totalAmount)}
                </div>
              </div>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Earned Date</th>
                    <th>Gross Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {slipPayment.earnings.map((e) => (
                    <tr key={e.id}>
                      <td>{new Date(e.earnedDate).toLocaleDateString()}</td>
                      <td className="mono">{formatInr(e.grossAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
