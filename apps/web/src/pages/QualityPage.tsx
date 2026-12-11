import { type SyntheticEvent, useCallback, useEffect, useState } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { downloadCsv, suggestDocCode } from '../components/ui/csvExport.ts';
import { DataTable, type Column } from '../components/ui/DataTable.tsx';
import { DocumentAttachmentsPanel } from '../components/ui/DocumentAttachmentsPanel.tsx';
import { Drawer } from '../components/ui/Drawer.tsx';
import {
  IconAlertTriangle,
  IconDownload,
  IconEye,
  IconPlus,
  IconQuality,
  IconSearch,
} from '../components/ui/Icons.tsx';
import { KpiCard } from '../components/ui/KpiCard.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';

interface QualityInspection {
  id: string;
  inspectionNumber: string;
  productionBatchId: string;
  outcome: string;
  inspectedQuantity: string;
  rejectedQuantity: string;
  inspectedAt: string;
  notes: string | null;
  productionBatch: {
    id: string;
    batchNumber: string;
    status: string;
  };
}

interface ProductionPlanOpt {
  batches: Array<{
    id: string;
    batchNumber: string;
    product: { name: string };
  }>;
}

type QcDrawer = 'new-qc' | 'inspect-qc' | null;

export function QualityPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('quality:write');

  const [inspections, setInspections] = useState<QualityInspection[]>([]);
  const [batches, setBatches] = useState<Array<{ id: string; label: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [drawer, setDrawer] = useState<QcDrawer>(null);
  const [selectedQc, setSelectedQc] = useState<QualityInspection | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState('ALL');

  // New inspection form
  const [inspectionNumber, setInspectionNumber] = useState(() => suggestDocCode('QC'));
  const [productionBatchId, setProductionBatchId] = useState('');
  const [outcome, setOutcome] = useState<'PENDING' | 'PASSED' | 'FAILED' | 'REWORK'>('PASSED');
  const [inspectedQuantity, setInspectedQuantity] = useState('50');
  const [rejectedQuantity, setRejectedQuantity] = useState('0');
  const [notes, setNotes] = useState('');

  // CAPA form inside inspect drawer
  const [capaNote, setCapaNote] = useState('');

  const fetchAll = useCallback(async () => {
    const [qRes, pRes] = await Promise.all([
      apiRequest<QualityInspection[]>('/api/v1/quality/inspections?pageSize=100'),
      apiRequest<ProductionPlanOpt[]>('/api/v1/production/plans?pageSize=100').catch(() => ({
        data: [] as ProductionPlanOpt[],
      })),
    ]);
    const batchOpts = pRes.data.flatMap((plan) =>
      plan.batches.map((b) => ({
        id: b.id,
        label: `${b.batchNumber} — ${b.product.name}`,
      })),
    );
    return { inspections: qRes.data, batches: batchOpts };
  }, []);

  const applyBundle = useCallback(
    (bundle: {
      inspections: QualityInspection[];
      batches: Array<{ id: string; label: string }>;
    }) => {
      setInspections(bundle.inspections);
      setBatches(bundle.batches);
      setProductionBatchId((prev) => prev || bundle.batches[0]?.id || '');
      setSelectedQc((prev) =>
        prev ? (bundle.inspections.find((i) => i.id === prev.id) ?? prev) : null,
      );
    },
    [],
  );

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      applyBundle(await fetchAll());
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load QC inspections.');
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
          setError(err instanceof ApiClientError ? err.message : 'Failed to load QC inspections.');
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

  async function handleCreateInspection(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/quality/inspections', {
        method: 'POST',
        body: JSON.stringify({
          inspectionNumber,
          productionBatchId,
          outcome,
          inspectedQuantity,
          rejectedQuantity,
          notes: notes || undefined,
        }),
      });
      setInspectionNumber(suggestDocCode('QC'));
      setNotes('');
      setDrawer(null);
      setFeedback('Quality inspection logged cleanly.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to log QC inspection.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordCapa(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    if (!selectedQc || !capaNote.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/quality/${selectedQc.id}/corrective-action`, {
        method: 'PATCH',
        body: JSON.stringify({ correctiveAction: capaNote.trim() }),
      });
      setCapaNote('');
      setFeedback(`Corrective action recorded on ${selectedQc.inspectionNumber}.`);
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to record CAPA action.');
    } finally {
      setSubmitting(false);
    }
  }

  const totalInspected = inspections.reduce((s, q) => s + Number(q.inspectedQuantity), 0);
  const totalRejected = inspections.reduce((s, q) => s + Number(q.rejectedQuantity), 0);
  const yieldPct =
    totalInspected > 0
      ? Math.round(((totalInspected - totalRejected) / totalInspected) * 1000) / 10
      : 100;
  const openCapaCount = inspections.filter(
    (q) => q.outcome === 'FAILED' || q.outcome === 'REWORK' || q.outcome === 'PENDING',
  ).length;

  const normalizedSearch = searchTerm.trim().toLowerCase();
  const filtered = inspections.filter((q) => {
    const matchesOutcome = outcomeFilter === 'ALL' || q.outcome === outcomeFilter;
    const matchesSearch =
      !normalizedSearch ||
      q.inspectionNumber.toLowerCase().includes(normalizedSearch) ||
      q.productionBatch.batchNumber.toLowerCase().includes(normalizedSearch) ||
      (q.notes ?? '').toLowerCase().includes(normalizedSearch);
    return matchesOutcome && matchesSearch;
  });

  const columns: Column<QualityInspection>[] = [
    {
      key: 'num',
      header: 'Inspection # & Date',
      render: (q) => (
        <div>
          <span className="cell-title mono">{q.inspectionNumber}</span>
          <span className="cell-sub">{new Date(q.inspectedAt).toLocaleDateString()}</span>
        </div>
      ),
    },
    {
      key: 'batch',
      header: 'Production Batch',
      render: (q) => <strong className="mono">{q.productionBatch.batchNumber}</strong>,
    },
    {
      key: 'qty',
      header: 'Inspected / Rejected',
      render: (q) => (
        <div>
          <span className="mono">
            <strong>{q.inspectedQuantity}</strong> checked
          </span>
          <span
            className="cell-sub mono"
            style={{ color: Number(q.rejectedQuantity) > 0 ? 'var(--danger)' : undefined }}
          >
            {q.rejectedQuantity} rejected
          </span>
        </div>
      ),
    },
    {
      key: 'outcome',
      header: 'Verdict',
      render: (q) => (
        <StatusBadge status={q.outcome === 'REWORK' ? 'REWORK_REQUIRED' : q.outcome} />
      ),
    },
    {
      key: 'notes',
      header: 'Notes & CAPA Trail',
      render: (q) => (
        <span className="muted" style={{ fontSize: '0.83rem' }}>
          {q.notes
            ? q.notes.length > 68
              ? `${q.notes.slice(0, 68)}...`
              : q.notes
            : 'No defect remarks'}
        </span>
      ),
    },
    {
      key: 'act',
      header: 'Actions',
      render: (q) => (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setSelectedQc(q);
            setDrawer('inspect-qc');
          }}
        >
          <IconEye size={13} /> CAPA / Docs
        </button>
      ),
    },
  ];

  return (
    <div>
      <div className="page-head">
        <div>
          <span className="page-eyebrow">
            <IconQuality size={12} /> Craft Quality Assurance
          </span>
          <h1>Quality Inspections &amp; CAPA</h1>
          <p className="page-subtitle">
            Monitor batch first-pass yield, record rework verdicts, and document corrective actions.
          </p>
        </div>

        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              downloadCsv(
                'kottravai-qc-inspections.csv',
                ['Inspection #', 'Batch #', 'Outcome', 'Inspected Qty', 'Rejected Qty', 'Notes'],
                filtered.map((q) => [
                  q.inspectionNumber,
                  q.productionBatch.batchNumber,
                  q.outcome,
                  q.inspectedQuantity,
                  q.rejectedQuantity,
                  q.notes ?? '',
                ]),
              );
            }}
          >
            <IconDownload size={15} /> Export QC CSV
          </button>
          {canWrite && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setDrawer('new-qc');
              }}
            >
              <IconPlus size={15} /> Log Inspection
            </button>
          )}
        </div>
      </div>

      <AlertBanner kind="error" message={error} />
      <AlertBanner kind="success" message={feedback} />

      <div className="kpi-grid">
        <KpiCard
          label="First-Pass Quality Yield"
          tone="success"
          icon={<IconQuality size={16} />}
          value={`${String(yieldPct)}%`}
          sub={`${String(totalInspected)} units inspected`}
        />
        <KpiCard
          label="Total Rejected / Rework"
          tone={totalRejected > 0 ? 'warning' : 'default'}
          value={totalRejected}
          sub="Units flagged across clusters"
        />
        <KpiCard
          label="Open CAPA / Pending Queue"
          tone={openCapaCount > 0 ? 'warning' : 'success'}
          icon={<IconAlertTriangle size={16} />}
          value={openCapaCount}
          sub="Pending, Rework, or Failed inspections"
        />
        <KpiCard label="Total QC Audits" value={inspections.length} sub="Batch inspection logs" />
      </div>

      <section className="panel">
        <div className="filter-toolbar">
          <div className="filter-toolbar-left">
            <div className="input-icon-wrap">
              <IconSearch size={15} />
              <input
                type="search"
                aria-label="Filter quality inspections"
                placeholder="Search inspection #, batch #, or notes..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                }}
              />
            </div>
            <select
              className="filter-select"
              aria-label="Filter inspection verdict"
              value={outcomeFilter}
              onChange={(e) => {
                setOutcomeFilter(e.target.value);
              }}
            >
              <option value="ALL">All Verdicts</option>
              <option value="PASSED">Passed</option>
              <option value="REWORK">Rework Required</option>
              <option value="FAILED">Failed</option>
              <option value="PENDING">Pending</option>
            </select>
          </div>
          <span className="muted" style={{ fontSize: '0.82rem' }}>
            {filtered.length} inspections shown
          </span>
        </div>

        <DataTable
          columns={columns}
          rows={filtered}
          rowKey={(q) => q.id}
          loading={loading}
          error={null}
          emptyMessage="No quality inspections match your filters."
        />
      </section>

      <Drawer
        open={drawer === 'new-qc'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Log Quality Inspection"
        subtitle="Record batch verdict and defect counts."
        icon={<IconQuality size={18} />}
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
              form="qc-form"
              className="btn"
              disabled={submitting || !productionBatchId}
            >
              {submitting ? 'Saving...' : 'Record Inspection'}
            </button>
          </>
        }
      >
        <form
          id="qc-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleCreateInspection(e);
          }}
        >
          <div className="form-grid">
            <div>
              <label htmlFor="qc-num">Inspection Number</label>
              <input
                id="qc-num"
                className="mono"
                required
                value={inspectionNumber}
                onChange={(e) => {
                  setInspectionNumber(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="qc-out">Inspection Verdict</label>
              <select
                id="qc-out"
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
            </div>
          </div>

          <div>
            <label htmlFor="qc-batch">Production Batch</label>
            <select
              id="qc-batch"
              required
              value={productionBatchId}
              onChange={(e) => {
                setProductionBatchId(e.target.value);
              }}
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>

          <div className="form-grid">
            <div>
              <label htmlFor="qc-insp">Inspected Quantity</label>
              <input
                id="qc-insp"
                type="number"
                step="1"
                min="1"
                required
                value={inspectedQuantity}
                onChange={(e) => {
                  setInspectedQuantity(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="qc-rej">Rejected Quantity</label>
              <input
                id="qc-rej"
                type="number"
                step="1"
                min="0"
                required
                value={rejectedQuantity}
                onChange={(e) => {
                  setRejectedQuantity(e.target.value);
                }}
              />
            </div>
          </div>

          <div>
            <label htmlFor="qc-notes">Defect Findings &amp; Finish Notes</label>
            <textarea
              id="qc-notes"
              rows={3}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
              }}
              placeholder="Natural oil coat consistency, edge sanding symmetry, moisture check..."
            />
          </div>
        </form>
      </Drawer>

      <Drawer
        open={drawer === 'inspect-qc' && selectedQc !== null}
        onClose={() => {
          setDrawer(null);
        }}
        size="lg"
        title={selectedQc ? `Inspection ${selectedQc.inspectionNumber}` : 'Inspection Details'}
        subtitle={selectedQc ? `Batch ${selectedQc.productionBatch.batchNumber}` : ''}
      >
        {selectedQc && (
          <div className="form-stack">
            <div className="panel" style={{ marginBottom: 0 }}>
              <div
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <strong>Quality Remarks &amp; Corrective History</strong>
                <StatusBadge
                  status={selectedQc.outcome === 'REWORK' ? 'REWORK_REQUIRED' : selectedQc.outcome}
                />
              </div>
              <p style={{ margin: '0.6rem 0 0', whiteSpace: 'pre-wrap', fontSize: '0.88rem' }}>
                {selectedQc.notes ?? 'No remarks logged yet.'}
              </p>
            </div>

            {canWrite && (
              <form
                className="panel form-stack"
                style={{ marginBottom: 0 }}
                onSubmit={(e) => {
                  void handleRecordCapa(e);
                }}
              >
                <div>
                  <label htmlFor="capa-input">Log Corrective &amp; Preventive Action (CAPA)</label>
                  <textarea
                    id="capa-input"
                    rows={2}
                    required
                    value={capaNote}
                    onChange={(e) => {
                      setCapaNote(e.target.value);
                    }}
                    placeholder="e.g., Re-cured coconut shells for 48 hrs and buff-polished Batch B edges..."
                  />
                </div>
                <button type="submit" className="btn" disabled={submitting}>
                  {submitting ? 'Saving CAPA...' : 'Append Corrective Action'}
                </button>
              </form>
            )}

            <DocumentAttachmentsPanel
              entityType="QualityInspection"
              entityId={selectedQc.id}
              canWrite={canWrite}
            />
          </div>
        )}
      </Drawer>
    </div>
  );
}
