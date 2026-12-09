import { useEffect, useState, type SyntheticEvent } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { DataTable } from '../components/ui/DataTable.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';

interface ProductionBatch {
  id: string;
  batchNumber: string;
  status: string;
  targetQuantity?: string;
  producedQuantity?: string;
}

interface ProductionPlan {
  id: string;
  planNumber: string;
  status: string;
  batches: ProductionBatch[];
}

type ProdTab = 'plans' | 'batches' | 'assignments' | 'work-logs';

export function ProductionPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('production:write');
  const [tab, setTab] = useState<ProdTab>('plans');
  const [plans, setPlans] = useState<ProductionPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [planNumber, setPlanNumber] = useState('');
  const [notes, setNotes] = useState('');

  const [batchNumber, setBatchNumber] = useState('');
  const [batchPlanId, setBatchPlanId] = useState('');
  const [batchProductId, setBatchProductId] = useState('');
  const [batchTargetQty, setBatchTargetQty] = useState('');

  const [issueBatchId, setIssueBatchId] = useState('');
  const [issueMaterialId, setIssueMaterialId] = useState('');
  const [issueLocationId, setIssueLocationId] = useState('');
  const [issueQty, setIssueQty] = useState('');

  const [assignBatchId, setAssignBatchId] = useState('');
  const [assignArtisanId, setAssignArtisanId] = useState('');
  const [assignQty, setAssignQty] = useState('');

  const [logAssignmentId, setLogAssignmentId] = useState('');
  const [logDate, setLogDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [logQty, setLogQty] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function run(): Promise<void> {
      try {
        const res = await apiRequest<ProductionPlan[]>('/api/v1/production/plans');
        if (!cancelled) {
          setPlans(res.data);
          setError(null);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof ApiClientError ? err.message : 'Failed to load production plans.',
          );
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

  async function handleCreatePlan(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<ProductionPlan>('/api/v1/production/plans', {
        method: 'POST',
        body: JSON.stringify({ planNumber, ...(notes.trim() ? { notes: notes.trim() } : {}) }),
      });
      setPlans((prev) => [{ ...res.data, batches: [] }, ...prev]);
      setPlanNumber('');
      setNotes('');
      setSuccess('Production plan created.');
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create production plan.');
    }
  }

  async function handleCreateBatch(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/api/v1/production/batches', {
        method: 'POST',
        body: JSON.stringify({
          batchNumber,
          productionPlanId: batchPlanId,
          productId: batchProductId,
          targetQuantity: batchTargetQty,
        }),
      });
      setBatchNumber('');
      setBatchTargetQty('');
      setSuccess('Production batch created.');
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create batch.');
    }
  }

  async function handleIssueMaterial(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/api/v1/production/batches/${issueBatchId}/issue-material`, {
        method: 'POST',
        body: JSON.stringify({
          rawMaterialId: issueMaterialId,
          locationId: issueLocationId,
          quantity: issueQty,
        }),
      });
      setIssueQty('');
      setSuccess('Raw material issued to production batch.');
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to issue material.');
    }
  }

  async function handleCreateAssignment(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/api/v1/production/assignments', {
        method: 'POST',
        body: JSON.stringify({
          productionBatchId: assignBatchId,
          artisanId: assignArtisanId,
          assignedQuantity: assignQty,
        }),
      });
      setAssignQty('');
      setSuccess('Work assignment created.');
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create work assignment.');
    }
  }

  async function handleRecordWorkLog(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/api/v1/production/work-logs', {
        method: 'POST',
        body: JSON.stringify({
          workAssignmentId: logAssignmentId,
          workDate: logDate,
          quantityCompleted: logQty,
        }),
      });
      setLogQty('');
      setSuccess('Work log recorded.');
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to record work log.');
    }
  }

  const allBatches = plans.flatMap((p) => p.batches);

  return (
    <div>
      <div className="tabs">
        <button
          type="button"
          className={tab === 'plans' ? 'active' : ''}
          onClick={() => {
            setTab('plans');
          }}
        >
          Production Plans
        </button>
        <button
          type="button"
          className={tab === 'batches' ? 'active' : ''}
          onClick={() => {
            setTab('batches');
          }}
        >
          Batches
        </button>
        <button
          type="button"
          className={tab === 'assignments' ? 'active' : ''}
          onClick={() => {
            setTab('assignments');
          }}
        >
          Work Assignments
        </button>
        <button
          type="button"
          className={tab === 'work-logs' ? 'active' : ''}
          onClick={() => {
            setTab('work-logs');
          }}
        >
          Work Logs
        </button>
      </div>

      <AlertBanner kind="error" message={error} />
      <AlertBanner kind="success" message={success} />

      {tab === 'plans' && canWrite && (
        <form
          className="card"
          onSubmit={(e) => {
            void handleCreatePlan(e);
          }}
        >
          <h3 style={{ marginTop: 0 }}>New Production Plan</h3>
          <div className="form-grid">
            <label className="field">
              Plan Number *
              <input
                required
                value={planNumber}
                onChange={(e) => {
                  setPlanNumber(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Notes
              <input
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn">
            Create Plan
          </button>
        </form>
      )}

      {tab === 'batches' && canWrite && (
        <form
          className="card"
          onSubmit={(e) => {
            void handleCreateBatch(e);
          }}
        >
          <h3 style={{ marginTop: 0 }}>New Production Batch</h3>
          <div className="form-grid">
            <label className="field">
              Batch Number *
              <input
                required
                value={batchNumber}
                onChange={(e) => {
                  setBatchNumber(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Plan ID *
              <input
                required
                value={batchPlanId}
                onChange={(e) => {
                  setBatchPlanId(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Product ID *
              <input
                required
                value={batchProductId}
                onChange={(e) => {
                  setBatchProductId(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Target Quantity *
              <input
                required
                value={batchTargetQty}
                onChange={(e) => {
                  setBatchTargetQty(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn">
            Create Batch
          </button>
        </form>
      )}

      {tab === 'batches' && canWrite && (
        <form
          className="card"
          onSubmit={(e) => {
            void handleIssueMaterial(e);
          }}
        >
          <h3 style={{ marginTop: 0 }}>Issue Raw Material to Batch</h3>
          <div className="form-grid">
            <label className="field">
              Batch ID *
              <input
                required
                value={issueBatchId}
                onChange={(e) => {
                  setIssueBatchId(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Raw Material ID *
              <input
                required
                value={issueMaterialId}
                onChange={(e) => {
                  setIssueMaterialId(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Location ID *
              <input
                required
                value={issueLocationId}
                onChange={(e) => {
                  setIssueLocationId(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Quantity *
              <input
                required
                value={issueQty}
                onChange={(e) => {
                  setIssueQty(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn">
            Issue Material
          </button>
        </form>
      )}

      {tab === 'assignments' && canWrite && (
        <form
          className="card"
          onSubmit={(e) => {
            void handleCreateAssignment(e);
          }}
        >
          <h3 style={{ marginTop: 0 }}>Assign Work to Artisan</h3>
          <div className="form-grid">
            <label className="field">
              Batch ID *
              <input
                required
                value={assignBatchId}
                onChange={(e) => {
                  setAssignBatchId(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Artisan ID *
              <input
                required
                value={assignArtisanId}
                onChange={(e) => {
                  setAssignArtisanId(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Assigned Quantity *
              <input
                required
                value={assignQty}
                onChange={(e) => {
                  setAssignQty(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn">
            Assign Work
          </button>
        </form>
      )}

      {tab === 'work-logs' && canWrite && (
        <form
          className="card"
          onSubmit={(e) => {
            void handleRecordWorkLog(e);
          }}
        >
          <h3 style={{ marginTop: 0 }}>Record Completed Work</h3>
          <div className="form-grid">
            <label className="field">
              Assignment ID *
              <input
                required
                value={logAssignmentId}
                onChange={(e) => {
                  setLogAssignmentId(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Work Date *
              <input
                type="date"
                required
                value={logDate}
                onChange={(e) => {
                  setLogDate(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Quantity Completed *
              <input
                required
                value={logQty}
                onChange={(e) => {
                  setLogQty(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn">
            Record Work Log
          </button>
        </form>
      )}

      <div className="card">
        {tab === 'batches' ? (
          <DataTable
            columns={[
              { key: 'num', header: 'Batch #', render: (r) => r.batchNumber },
              { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
              { key: 'target', header: 'Target', render: (r) => r.targetQuantity ?? '-' },
              { key: 'prod', header: 'Produced', render: (r) => r.producedQuantity ?? '0' },
            ]}
            rows={allBatches}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
          />
        ) : (
          <DataTable
            columns={[
              { key: 'num', header: 'Plan #', render: (r) => r.planNumber },
              { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
              { key: 'batches', header: 'Batches', render: (r) => r.batches.length },
            ]}
            rows={plans}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
          />
        )}
      </div>
    </div>
  );
}
