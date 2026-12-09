import { useEffect, useState, type SyntheticEvent } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { DataTable } from '../components/ui/DataTable.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';

interface QualityInspection {
  id: string;
  inspectionNumber: string;
  outcome: string;
  inspectedQuantity: string;
  rejectedQuantity: string;
  productionBatch?: { batchNumber: string };
}

export function QualityPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('quality:write');
  const [inspections, setInspections] = useState<QualityInspection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [inspectionNumber, setInspectionNumber] = useState('');
  const [productionBatchId, setProductionBatchId] = useState('');
  const [outcome, setOutcome] = useState<'PENDING' | 'PASSED' | 'FAILED' | 'REWORK'>('PASSED');
  const [inspectedQuantity, setInspectedQuantity] = useState('');
  const [rejectedQuantity, setRejectedQuantity] = useState('0');

  useEffect(() => {
    let cancelled = false;
    async function run(): Promise<void> {
      try {
        const res = await apiRequest<QualityInspection[]>('/api/v1/quality/inspections');
        if (!cancelled) {
          setInspections(res.data);
          setError(null);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof ApiClientError ? err.message : 'Failed to load inspections.');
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

  async function handleCreateInspection(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<QualityInspection>('/api/v1/quality/inspections', {
        method: 'POST',
        body: JSON.stringify({
          inspectionNumber,
          productionBatchId,
          outcome,
          inspectedQuantity,
          rejectedQuantity,
        }),
      });
      setInspections((prev) => [res.data, ...prev]);
      setInspectionNumber('');
      setProductionBatchId('');
      setInspectedQuantity('');
      setRejectedQuantity('0');
      setSuccess('Quality inspection recorded.');
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to record inspection.');
    }
  }

  return (
    <div>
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
              Batch ID *
              <input
                required
                value={productionBatchId}
                onChange={(e) => {
                  setProductionBatchId(e.target.value);
                }}
              />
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
                value={rejectedQuantity}
                onChange={(e) => {
                  setRejectedQuantity(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn">
            Record Inspection
          </button>
        </form>
      )}

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Quality Inspections</h2>
        <DataTable
          columns={[
            { key: 'num', header: 'Inspection #', render: (r) => r.inspectionNumber },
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
            ...(canWrite
              ? [
                  {
                    key: 'actions',
                    header: 'Corrective Action',
                    render: (r: (typeof inspections)[number]) =>
                      r.outcome !== 'PASSED' ? (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            const action = window.prompt('Enter corrective action:');
                            if (action?.trim()) {
                              void apiRequest(`/api/v1/quality/${r.id}/corrective-action`, {
                                method: 'PATCH',
                                body: JSON.stringify({ correctiveAction: action.trim() }),
                              }).then(() => {
                                setSuccess('Corrective action recorded.');
                              });
                            }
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
