import { useEffect, useState, type SyntheticEvent } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { DataTable } from '../components/ui/DataTable.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';

interface Artisan {
  id: string;
  artisanCode: string;
  fullName: string;
  isActive: boolean;
  cluster?: { name: string };
}

type ArtisanTab = 'artisans' | 'attendance' | 'rates' | 'earnings';

export function ArtisansPaymentsPage() {
  const { hasPermission } = useAuth();
  const canWriteArtisans = hasPermission('artisans:write');
  const canWritePayments = hasPermission('payments:write');
  const [tab, setTab] = useState<ArtisanTab>('artisans');
  const [artisans, setArtisans] = useState<Artisan[]>([]);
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

  const [rateBasis, setRateBasis] = useState<'PER_UNIT' | 'PER_HOUR' | 'PER_DAY'>('PER_UNIT');
  const [rateAmount, setRateAmount] = useState('');
  const [rateEffectiveFrom, setRateEffectiveFrom] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );

  const [earnArtisanId, setEarnArtisanId] = useState('');
  const [earnRateId, setEarnRateId] = useState('');
  const [earnUnits, setEarnUnits] = useState('');
  const [earnDate, setEarnDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [payReference, setPayReference] = useState('');
  const [payArtisanId, setPayArtisanId] = useState('');
  const [payEarningIds, setPayEarningIds] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function run(): Promise<void> {
      try {
        const res = await apiRequest<Artisan[]>('/api/v1/artisans');
        if (!cancelled) {
          setArtisans(res.data);
          setError(null);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof ApiClientError ? err.message : 'Failed to load artisans.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleCreateArtisan(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<Artisan>('/api/v1/artisans', {
        method: 'POST',
        body: JSON.stringify({ artisanCode, fullName, clusterId }),
      });
      setArtisans((prev) => [res.data, ...prev]);
      setArtisanCode('');
      setFullName('');
      setClusterId('');
      setSuccess('Artisan registered.');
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
        }),
      });
      setSuccess('Attendance recorded.');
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
          rateBasis,
          rateAmount,
          effectiveFrom: rateEffectiveFrom,
        }),
      });
      setRateAmount('');
      setSuccess('Work rate created.');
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
          workRateId: earnRateId,
          quantityOrUnits: earnUnits,
          earnedDate: earnDate,
        }),
      });
      setEarnUnits('');
      setSuccess('Artisan earning calculated and recorded.');
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to record earning.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreatePayment(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const earningIds = payEarningIds
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await apiRequest('/api/v1/artisans/payments', {
        method: 'POST',
        body: JSON.stringify({
          paymentReference: payReference,
          artisanId: payArtisanId,
          earningIds,
        }),
      });
      setPayReference('');
      setPayEarningIds('');
      setSuccess('Payment record created.');
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create payment.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="tabs">
        <button
          type="button"
          className={tab === 'artisans' ? 'active' : ''}
          onClick={() => {
            setTab('artisans');
          }}
        >
          Artisans
        </button>
        <button
          type="button"
          className={tab === 'attendance' ? 'active' : ''}
          onClick={() => {
            setTab('attendance');
          }}
        >
          Attendance
        </button>
        {canWritePayments && (
          <button
            type="button"
            className={tab === 'rates' ? 'active' : ''}
            onClick={() => {
              setTab('rates');
            }}
          >
            Work Rates
          </button>
        )}
        {canWritePayments && (
          <button
            type="button"
            className={tab === 'earnings' ? 'active' : ''}
            onClick={() => {
              setTab('earnings');
            }}
          >
            Earnings & Payments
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
          <h3 style={{ marginTop: 0 }}>Register Artisan</h3>
          <div className="form-grid">
            <label className="field">
              Artisan Code *
              <input
                required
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
              Cluster ID *
              <input
                required
                value={clusterId}
                onChange={(e) => {
                  setClusterId(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn" disabled={submitting}>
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
          <h3 style={{ marginTop: 0 }}>Record Attendance</h3>
          <div className="form-grid">
            <label className="field">
              Artisan ID *
              <input
                required
                value={attArtisanId}
                onChange={(e) => {
                  setAttArtisanId(e.target.value);
                }}
              />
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
          </div>
          <button type="submit" className="btn" disabled={submitting}>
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
        <>
          <form
            className="card"
            onSubmit={(e) => {
              void handleCreateEarning(e);
            }}
          >
            <h3 style={{ marginTop: 0 }}>Calculate & Record Earning</h3>
            <div className="form-grid">
              <label className="field">
                Artisan ID *
                <input
                  required
                  value={earnArtisanId}
                  onChange={(e) => {
                    setEarnArtisanId(e.target.value);
                  }}
                />
              </label>
              <label className="field">
                Work Rate ID *
                <input
                  required
                  value={earnRateId}
                  onChange={(e) => {
                    setEarnRateId(e.target.value);
                  }}
                />
              </label>
              <label className="field">
                Quantity / Units *
                <input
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
            <button type="submit" className="btn" disabled={submitting}>
              Record Earning
            </button>
          </form>

          <form
            className="card"
            onSubmit={(e) => {
              void handleCreatePayment(e);
            }}
          >
            <h3 style={{ marginTop: 0 }}>Record Payment</h3>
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
                Artisan ID *
                <input
                  required
                  value={payArtisanId}
                  onChange={(e) => {
                    setPayArtisanId(e.target.value);
                  }}
                />
              </label>
              <label className="field">
                Earning IDs (comma-separated) *
                <input
                  required
                  value={payEarningIds}
                  onChange={(e) => {
                    setPayEarningIds(e.target.value);
                  }}
                />
              </label>
            </div>
            <button type="submit" className="btn" disabled={submitting}>
              Record Payment
            </button>
          </form>
        </>
      )}

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Artisans & Cluster Roster</h2>
        <DataTable
          columns={[
            { key: 'code', header: 'Artisan Code', render: (r) => r.artisanCode },
            { key: 'name', header: 'Name', render: (r) => r.fullName },
            { key: 'cluster', header: 'Cluster', render: (r) => r.cluster?.name ?? '-' },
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
    </div>
  );
}
