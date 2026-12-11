import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { DataTable } from '../components/ui/DataTable.tsx';
import { KpiCard } from '../components/ui/KpiCard.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { downloadCsv, suggestDocCode } from '../components/ui/csvExport.ts';

interface QualityInspection {
  id: string;
  inspectionNumber: string;
  outcome: string;
  inspectedQuantity: string;
  rejectedQuantity: string;
  inspectedAt: string;
  notes: string | null;
  productionBatch?: {
    id: string;
    batchNumber: string;
    product?: { name: string };
  };
}

interface PlanWithBatches {
  id: string;
  batches: Array<{
    id: string;
    batchNumber: string;
    status: string;
    producedQuantity: string;
    targetQuantity: string;
    product?: { name: string };
  }>;
}

export function QualityPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('quality:write');
  const canReadProduction = hasPermission('production:read');

  const [inspections, setInspections] = useState<QualityInspection[]>([]);
  const [batches, setBatches] = useState<PlanWithBatches['batches']>([]);
  const [outcomeFilter, setOutcomeFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [inspectionNumber, setInspectionNumber] = useState(() => suggestDocCode('QI'));
  const [productionBatchId, setProductionBatchId] = useState('');
  const [outcome, setOutcome] = useState<'PENDING' | 'PASSED' | 'FAILED' | 'REWORK'>('PASSED');
  const [inspectedQuantity, setInspectedQuantity] = useState('');
  const [rejectedQuantity, setRejectedQuantity] = useState('0');
  const [notes, setNotes] = useState('');

  const [actionTarget, setActionTarget] = useState<QualityInspection | null>(null);
  const [actionNote, setActionNote] = useState('');

  const fetchQualityBundle = useCallback(async () => {
    const outcomeQuery = outcomeFilter ? `&outcome=${encodeURIComponent(outcomeFilter)}` : '';
    const res = await apiRequest<QualityInspection[]>(
      `/api/v1/quality/inspections?page=1&pageSize=50${outcomeQuery}`,
    );
    const plansRes = canReadProduction
      ? await apiRequest<PlanWithBatches[]>('/api/v1/production/plans?page=1&pageSize=50')
      : null;
    return { res, plansRes };
  }, [canReadProduction, outcomeFilter]);

  const applyQualityBundle = useCallback(
    (bundle: Awaited<ReturnType<typeof fetchQualityBundle>>) => {
      setInspections(bundle.res.data);
      if (bundle.plansRes) {
        const flatBatches = bundle.plansRes.data.flatMap((p) => p.batches);
        setBatches(flatBatches);
        const firstBatch = flatBatches[0];
        if (firstBatch) {
          setProductionBatchId((prev) => prev || firstBatch.id);
        }
      }
    },
    [],
  );

  const loadQualityData = useCallback(async () => {
    setLoading(true);
    try {
      const bundle = await fetchQualityBundle();
      applyQualityBundle(bundle);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load inspections.');
    } finally {
      setLoading(false);
    }
  }, [applyQualityBundle, fetchQualityBundle]);

  useEffect(() => {
    let cancelled = false;
    async function run(): Promise<void> {
      try {
        const bundle = await fetchQualityBundle();
        if (!cancelled) {
          applyQualityBundle(bundle);
          setError(null);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof ApiClientError ? err.message : 'Failed to load inspections.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [applyQualityBundle, fetchQualityBundle]);

  async function handleCreateInspection(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/api/v1/quality/inspections', {
        method: 'POST',
        body: JSON.stringify({
          inspectionNumber: inspectionNumber.trim(),
          productionBatchId,
          outcome,
          inspectedQuantity,
          rejectedQuantity,
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        }),
      });
      setInspectionNumber(suggestDocCode('QI'));
      setInspectedQuantity('');
      setRejectedQuantity('0');
      setNotes('');
      setSuccess('Quality inspection recorded.');
      await loadQualityData();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to record inspection.');
    }
  }

  async function handleSaveCorrectiveAction(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    if (!actionTarget || !actionNote.trim()) return;
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/api/v1/quality/${actionTarget.id}/corrective-action`, {
        method: 'PATCH',
        body: JSON.stringify({ correctiveAction: actionNote.trim() }),
      });
      setActionTarget(null);
      setActionNote('');
      setSuccess('Corrective action logged.');
      await loadQualityData();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save corrective action.');
    }
  }

  const totalInspected = inspections.reduce((s, r) => s + Number(r.inspectedQuantity), 0);
  const totalRejected = inspections.reduce((s, r) => s + Number(r.rejectedQuantity), 0);
  const passYield =
    totalInspected > 0
      ? (((totalInspected - totalRejected) / totalInspected) * 100).toFixed(1)
      : '100.0';
  const attentionCount = inspections.filter((i) => i.outcome !== 'PASSED').length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Quality Control & Defect Yield Tracking</h1>
          <p>
            Record batch-level QC sign-offs, monitor first-pass yield, and track corrective actions
            without leaving the shop floor.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={inspections.length === 0}
            onClick={() => {
              downloadCsv(
                'kottravai-quality-inspections.csv',
                ['Inspection #', 'Batch #', 'Outcome', 'Inspected', 'Rejected', 'Notes'],
                inspections.map((i) => [
                  i.inspectionNumber,
                  i.productionBatch?.batchNumber ?? '',
                  i.outcome,
                  i.inspectedQuantity,
                  i.rejectedQuantity,
                  i.notes ?? '',
                ]),
              );
            }}
          >
            Export QC CSV
          </button>
        </div>
      </div>

      <div className="grid-cards">
        <KpiCard
          label="First-Pass Yield"
          value={`${passYield}%`}
          hint={`${String(totalInspected)} units inspected`}
          tone={Number(passYield) >= 95 ? 'success' : 'warning'}
        />
        <KpiCard
          label="Rejected / Defective Units"
          value={String(totalRejected)}
          hint="Cumulative defects across inspections"
          tone={totalRejected > 0 ? 'warning' : 'success'}
        />
        <KpiCard
          label="Open QC Attention"
          value={String(attentionCount)}
          hint="Pending, rework, or failed inspections"
          tone={attentionCount > 0 ? 'danger' : 'success'}
        />
      </div>

      <AlertBanner kind="error" message={error} />
      <AlertBanner kind="success" message={success} />

      {canWrite && (
        <form
          className="card"
          onSubmit={(e) => {
            void handleCreateInspection(e);
          }}
        >
          <h3 style={{ marginTop: 0 }}>Record Quality Inspection</h3>
          <div className="form-grid">
            <label className="field">
              Inspection # *
              <input
                required
                value={inspectionNumber}
                onChange={(e) => {
                  setInspectionNumber(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Production Batch *
              <select
                required
                value={productionBatchId}
                onChange={(e) => {
                  setProductionBatchId(e.target.value);
                }}
              >
                <option value="">Select batch...</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batchNumber} {b.product ? `— ${b.product.name}` : ''} (Produced:{' '}
                    {b.producedQuantity}/{b.targetQuantity})
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Outcome *
              <select
                value={outcome}
                onChange={(e) => {
                  setOutcome(e.target.value as 'PENDING' | 'PASSED' | 'FAILED' | 'REWORK');
                }}
              >
                <option value="PASSED">PASSED</option>
                <option value="REWORK">REWORK</option>
                <option value="FAILED">FAILED</option>
                <option value="PENDING">PENDING</option>
              </select>
            </label>
            <label className="field">
              Inspected Qty *
              <input
                type="number"
                min="0.001"
                step="0.001"
                required
                value={inspectedQuantity}
                onChange={(e) => {
                  setInspectedQuantity(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Rejected Qty
              <input
                type="number"
                min="0"
                step="0.001"
                value={rejectedQuantity}
                onChange={(e) => {
                  setRejectedQuantity(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Inspection Notes
              <input
                placeholder="Observations or defect notes"
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn" disabled={!productionBatchId}>
            Record Inspection
          </button>
        </form>
      )}

      {actionTarget && canWrite && (
        <form
          className="card"
          style={{ background: 'var(--bg)' }}
          onSubmit={(e) => {
            void handleSaveCorrectiveAction(e);
          }}
        >
          <div className="card-header-row">
            <h3>Corrective Action for {actionTarget.inspectionNumber}</h3>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setActionTarget(null);
              }}
            >
              Cancel
            </button>
          </div>
          <label className="field" style={{ marginBottom: '0.75rem' }}>
            Corrective Action Taken *
            <input
              required
              placeholder="e.g., Re-braided basket rim & re-inspected lot"
              value={actionNote}
              onChange={(e) => {
                setActionNote(e.target.value);
              }}
            />
          </label>
          <button type="submit" className="btn btn-sm">
            Save Corrective Action
          </button>
        </form>
      )}

      <div className="card">
        <div className="card-header-row">
          <h2>Quality Inspections</h2>
          <label className="field" style={{ minWidth: '170px' }}>
            Filter Outcome
            <select
              value={outcomeFilter}
              onChange={(e) => {
                setOutcomeFilter(e.target.value);
              }}
            >
              <option value="">All Outcomes</option>
              <option value="PENDING">PENDING</option>
              <option value="PASSED">PASSED</option>
              <option value="REWORK">REWORK</option>
              <option value="FAILED">FAILED</option>
            </select>
          </label>
        </div>

        <DataTable
          columns={[
            {
              key: 'num',
              header: 'Inspection #',
              render: (r) => <strong>{r.inspectionNumber}</strong>,
            },
            {
              key: 'batch',
              header: 'Batch #',
              render: (r) => r.productionBatch?.batchNumber ?? '-',
            },
            {
              key: 'outcome',
              header: 'Outcome',
              render: (r) => <StatusBadge status={r.outcome} />,
            },
            { key: 'insp', header: 'Inspected', render: (r) => r.inspectedQuantity },
            { key: 'rej', header: 'Rejected', render: (r) => r.rejectedQuantity },
            {
              key: 'yield',
              header: 'Pass %',
              render: (r) => {
                const i = Number(r.inspectedQuantity);
                const rej = Number(r.rejectedQuantity);
                return i > 0 ? `${(((i - rej) / i) * 100).toFixed(1)}%` : '-';
              },
            },
            { key: 'notes', header: 'Notes', render: (r) => r.notes ?? '-' },
            ...(canWrite
              ? [
                  {
                    key: 'actions',
                    header: 'Corrective Action',
                    render: (r: QualityInspection) =>
                      r.outcome !== 'PASSED' ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setActionTarget(r);
                            setActionNote('');
                          }}
                        >
                          Record Action
                        </button>
                      ) : (
                        '-'
                      ),
                  },
                ]
              : []),
          ]}
          rows={inspections}
          rowKey={(r) => r.id}
          loading={loading}
          error={null}
        />
      </div>
    </div>
  );
}
