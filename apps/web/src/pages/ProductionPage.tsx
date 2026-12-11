import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { DataTable } from '../components/ui/DataTable.tsx';
import { ProgressBarRow } from '../components/ui/KpiCard.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { downloadCsv, suggestDocCode } from '../components/ui/csvExport.ts';

interface ClusterItem {
  id: string;
  code: string;
  name: string;
}

interface ProductOption {
  id: string;
  sku: string;
  name: string;
  unitOfMeasure: string;
}

interface SalesOrderOption {
  id: string;
  orderNumber: string;
  status: string;
  customer?: { name: string };
}

interface RawMaterialOption {
  id: string;
  sku: string;
  name: string;
  unitOfMeasure: string;
}

interface LocationOption {
  id: string;
  code: string;
  name: string;
}

interface ArtisanOption {
  id: string;
  artisanCode: string;
  fullName: string;
  cluster?: { code: string; name: string };
}

interface ProductionBatch {
  id: string;
  batchNumber: string;
  status: string;
  targetQuantity: string;
  producedQuantity: string;
  product?: { id: string; sku: string; name: string; unitOfMeasure: string };
  cluster?: { id: string; code: string; name: string } | null;
}

interface ProductionPlan {
  id: string;
  planNumber: string;
  status: string;
  plannedStartDate?: string | null;
  plannedEndDate?: string | null;
  notes?: string | null;
  cluster?: { id: string; code: string; name: string } | null;
  salesOrder?: { id: string; orderNumber: string } | null;
  batches: ProductionBatch[];
}

interface WorkAssignmentRow {
  id: string;
  assignedQuantity: string;
  status: string;
  assignedAt: string;
  artisan: { id: string; artisanCode: string; fullName: string };
  productionBatch: {
    id: string;
    batchNumber: string;
    product?: { sku: string; name: string } | null;
    cluster?: { code: string; name: string } | null;
  };
  workLogs?: Array<{ id: string; quantityCompleted: string }>;
}

interface WorkLogRow {
  id: string;
  workDate: string;
  quantityCompleted: string;
  hoursWorked: string | null;
  notes: string | null;
  artisan: { id: string; artisanCode: string; fullName: string };
  productionBatch: { id: string; batchNumber: string };
  workAssignment: { id: string; assignedQuantity: string; status: string };
}

type ProdTab = 'plans' | 'batches' | 'assignments' | 'work-logs';

export function ProductionPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('production:write');
  const canReadOrders = hasPermission('orders:read');
  const canReadInventory = hasPermission('inventory:read');
  const canReadArtisans = hasPermission('artisans:read');

  const [tab, setTab] = useState<ProdTab>('plans');
  const [plans, setPlans] = useState<ProductionPlan[]>([]);
  const [assignments, setAssignments] = useState<WorkAssignmentRow[]>([]);
  const [workLogs, setWorkLogs] = useState<WorkLogRow[]>([]);
  const [clusters, setClusters] = useState<ClusterItem[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [orders, setOrders] = useState<SalesOrderOption[]>([]);
  const [materials, setMaterials] = useState<RawMaterialOption[]>([]);
  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [artisans, setArtisans] = useState<ArtisanOption[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [planNumber, setPlanNumber] = useState(() => suggestDocCode('PLAN'));
  const [planClusterId, setPlanClusterId] = useState('');
  const [planOrderId, setPlanOrderId] = useState('');
  const [notes, setNotes] = useState('');

  const [batchNumber, setBatchNumber] = useState(() => suggestDocCode('BATCH'));
  const [batchPlanId, setBatchPlanId] = useState('');
  const [batchProductId, setBatchProductId] = useState('');
  const [batchClusterId, setBatchClusterId] = useState('');
  const [batchTargetQty, setBatchTargetQty] = useState('20');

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
  const [logHours, setLogHours] = useState('');
  const [logNotes, setLogNotes] = useState('');

  const fetchAllProduction = useCallback(async () => {
    const [plansRes, assignRes, logsRes, clusterRes] = await Promise.all([
      apiRequest<ProductionPlan[]>('/api/v1/production/plans?page=1&pageSize=50'),
      apiRequest<WorkAssignmentRow[]>('/api/v1/production/assignments?page=1&pageSize=50'),
      apiRequest<WorkLogRow[]>('/api/v1/production/work-logs?page=1&pageSize=50'),
      apiRequest<ClusterItem[]>('/api/v1/org/clusters'),
    ]);
    const [prodRes, ordRes] = canReadOrders
      ? await Promise.all([
          apiRequest<ProductOption[]>('/api/v1/products?page=1&pageSize=100'),
          apiRequest<SalesOrderOption[]>('/api/v1/sales-orders?page=1&pageSize=100'),
        ])
      : [null, null];
    const [matRes, locRes] = canReadInventory
      ? await Promise.all([
          apiRequest<RawMaterialOption[]>('/api/v1/inventory/raw-materials'),
          apiRequest<LocationOption[]>('/api/v1/org/locations'),
        ])
      : [null, null];
    const artRes = canReadArtisans
      ? await apiRequest<ArtisanOption[]>('/api/v1/artisans?page=1&pageSize=100')
      : null;

    return { plansRes, assignRes, logsRes, clusterRes, prodRes, ordRes, matRes, locRes, artRes };
  }, [canReadArtisans, canReadInventory, canReadOrders]);

  const applyProductionData = useCallback(
    (payload: Awaited<ReturnType<typeof fetchAllProduction>>) => {
      setPlans(payload.plansRes.data);
      setAssignments(payload.assignRes.data);
      setWorkLogs(payload.logsRes.data);
      setClusters(payload.clusterRes.data);

      const firstPlan = payload.plansRes.data[0];
      if (firstPlan) setBatchPlanId((prev) => prev || firstPlan.id);
      const allBatchesList = payload.plansRes.data.flatMap((p) => p.batches);
      const activeBatches = allBatchesList.filter(
        (b) => b.status !== 'COMPLETED' && b.status !== 'CANCELLED',
      );
      const defaultBatch = activeBatches[0] ?? allBatchesList[0];
      if (defaultBatch) {
        setIssueBatchId((prev) => prev || defaultBatch.id);
        setAssignBatchId((prev) => prev || defaultBatch.id);
      }
      const firstAssign = payload.assignRes.data[0];
      if (firstAssign) setLogAssignmentId((prev) => prev || firstAssign.id);
      const firstCluster = payload.clusterRes.data[0];
      if (firstCluster) setPlanClusterId((prev) => prev || firstCluster.id);

      if (payload.prodRes) {
        setProducts(payload.prodRes.data);
        const firstProd = payload.prodRes.data[0];
        if (firstProd) setBatchProductId((prev) => prev || firstProd.id);
      }
      if (payload.ordRes) setOrders(payload.ordRes.data);
      if (payload.matRes) {
        setMaterials(payload.matRes.data);
        const firstMat = payload.matRes.data[0];
        if (firstMat) setIssueMaterialId((prev) => prev || firstMat.id);
      }
      if (payload.locRes) {
        setLocations(payload.locRes.data);
        const firstLoc = payload.locRes.data[0];
        if (firstLoc) setIssueLocationId((prev) => prev || firstLoc.id);
      }
      if (payload.artRes) {
        setArtisans(payload.artRes.data);
        const firstArt = payload.artRes.data[0];
        if (firstArt) setAssignArtisanId((prev) => prev || firstArt.id);
      }
    },
    [],
  );

  const loadProductionData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAllProduction();
      applyProductionData(data);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load production data.');
    } finally {
      setLoading(false);
    }
  }, [applyProductionData, fetchAllProduction]);

  useEffect(() => {
    let cancelled = false;
    async function run(): Promise<void> {
      try {
        const data = await fetchAllProduction();
        if (!cancelled) {
          applyProductionData(data);
          setError(null);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof ApiClientError ? err.message : 'Failed to load production data.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [applyProductionData, fetchAllProduction]);

  async function handleCreatePlan(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/api/v1/production/plans', {
        method: 'POST',
        body: JSON.stringify({
          planNumber: planNumber.trim(),
          ...(planClusterId ? { clusterId: planClusterId } : {}),
          ...(planOrderId ? { salesOrderId: planOrderId } : {}),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        }),
      });
      setPlanNumber(suggestDocCode('PLAN'));
      setNotes('');
      setSuccess('Production plan created.');
      await loadProductionData();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create production plan.');
    }
  }

  async function handlePlanStatus(id: string, status: string): Promise<void> {
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/api/v1/production/plans/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setSuccess(`Production plan moved to ${status}.`);
      await loadProductionData();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update plan status.');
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
          batchNumber: batchNumber.trim(),
          productionPlanId: batchPlanId,
          productId: batchProductId,
          ...(batchClusterId ? { clusterId: batchClusterId } : {}),
          targetQuantity: batchTargetQty,
        }),
      });
      setBatchNumber(suggestDocCode('BATCH'));
      setSuccess('Production batch created.');
      await loadProductionData();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create batch.');
    }
  }

  async function handleBatchStatus(id: string, status: string): Promise<void> {
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/api/v1/production/batches/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setSuccess(`Batch status updated to ${status}.`);
      await loadProductionData();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update batch status.');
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
      await loadProductionData();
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
          ...(logHours.trim() ? { hoursWorked: logHours.trim() } : {}),
          ...(logNotes.trim() ? { notes: logNotes.trim() } : {}),
        }),
      });
      setLogQty('');
      setLogHours('');
      setLogNotes('');
      setSuccess('Work log recorded and batch produced quantity updated.');
      await loadProductionData();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to record work log.');
    }
  }

  const allBatches = plans.flatMap((p) => p.batches);
  const openBatches = allBatches.filter(
    (b) => b.status !== 'COMPLETED' && b.status !== 'CANCELLED',
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Cluster Production, Batches & Shop-Floor Work Logs</h1>
          <p>
            Schedule plans across craft clusters, issue materials from stores, assign batches to
            artisans, and log daily output.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={allBatches.length === 0}
            onClick={() => {
              downloadCsv(
                'kottravai-production-batches.csv',
                ['Batch #', 'Product', 'Cluster', 'Status', 'Target', 'Produced'],
                allBatches.map((b) => [
                  b.batchNumber,
                  b.product?.name ?? '-',
                  b.cluster?.name ?? '-',
                  b.status,
                  b.targetQuantity,
                  b.producedQuantity,
                ]),
              );
            }}
          >
            Export Batches CSV
          </button>
        </div>
      </div>

      <div className="tabs">
        <button
          type="button"
          className={tab === 'plans' ? 'active' : ''}
          onClick={() => {
            setTab('plans');
          }}
        >
          Production Plans ({plans.length})
        </button>
        <button
          type="button"
          className={tab === 'batches' ? 'active' : ''}
          onClick={() => {
            setTab('batches');
          }}
        >
          Batches ({allBatches.length})
        </button>
        <button
          type="button"
          className={tab === 'assignments' ? 'active' : ''}
          onClick={() => {
            setTab('assignments');
          }}
        >
          Work Assignments ({assignments.length})
        </button>
        <button
          type="button"
          className={tab === 'work-logs' ? 'active' : ''}
          onClick={() => {
            setTab('work-logs');
          }}
        >
          Work Logs ({workLogs.length})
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
              Artisan Cluster
              <select
                value={planClusterId}
                onChange={(e) => {
                  setPlanClusterId(e.target.value);
                }}
              >
                <option value="">All / Multi-Cluster</option>
                {clusters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </label>
            {canReadOrders && (
              <label className="field">
                Linked Sales Order
                <select
                  value={planOrderId}
                  onChange={(e) => {
                    setPlanOrderId(e.target.value);
                  }}
                >
                  <option value="">Stock Replenishment (No SO)</option>
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber} {o.customer ? `— ${o.customer.name}` : ''} ({o.status})
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="field">
              Notes
              <input
                placeholder="Batch shift or delivery milestone"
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
        <div className="grid-two">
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
                Production Plan *
                <select
                  required
                  value={batchPlanId}
                  onChange={(e) => {
                    setBatchPlanId(e.target.value);
                  }}
                >
                  <option value="">Select plan...</option>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.planNumber} ({p.status})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Product *
                <select
                  required
                  value={batchProductId}
                  onChange={(e) => {
                    setBatchProductId(e.target.value);
                  }}
                >
                  <option value="">Select product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Cluster
                <select
                  value={batchClusterId}
                  onChange={(e) => {
                    setBatchClusterId(e.target.value);
                  }}
                >
                  <option value="">Inherit from plan</option>
                  {clusters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Target Quantity *
                <input
                  type="number"
                  min="1"
                  step="0.001"
                  required
                  value={batchTargetQty}
                  onChange={(e) => {
                    setBatchTargetQty(e.target.value);
                  }}
                />
              </label>
            </div>
            <button type="submit" className="btn" disabled={!batchPlanId || !batchProductId}>
              Create Batch
            </button>
          </form>

          {canReadInventory && (
            <form
              className="card"
              onSubmit={(e) => {
                void handleIssueMaterial(e);
              }}
            >
              <h3 style={{ marginTop: 0 }}>Issue Raw Material to Batch</h3>
              <div className="form-grid">
                <label className="field">
                  Active Batch *
                  <select
                    required
                    value={issueBatchId}
                    onChange={(e) => {
                      setIssueBatchId(e.target.value);
                    }}
                  >
                    <option value="">Select batch...</option>
                    {openBatches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.batchNumber} {b.product ? `— ${b.product.name}` : ''} ({b.status})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Raw Material *
                  <select
                    required
                    value={issueMaterialId}
                    onChange={(e) => {
                      setIssueMaterialId(e.target.value);
                    }}
                  >
                    <option value="">Select material...</option>
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.sku} — {m.name} ({m.unitOfMeasure})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Source Store Location *
                  <select
                    required
                    value={issueLocationId}
                    onChange={(e) => {
                      setIssueLocationId(e.target.value);
                    }}
                  >
                    <option value="">Select location...</option>
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.code} — {l.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Issue Quantity *
                  <input
                    type="number"
                    min="0.001"
                    step="0.001"
                    required
                    value={issueQty}
                    onChange={(e) => {
                      setIssueQty(e.target.value);
                    }}
                  />
                </label>
              </div>
              <button
                type="submit"
                className="btn"
                disabled={!issueBatchId || !issueMaterialId || !issueLocationId}
              >
                Issue Material
              </button>
            </form>
          )}
        </div>
      )}

      {tab === 'assignments' && canWrite && (
        <form
          className="card"
          onSubmit={(e) => {
            void handleCreateAssignment(e);
          }}
        >
          <h3 style={{ marginTop: 0 }}>Assign Batch Work to Artisan</h3>
          <div className="form-grid">
            <label className="field">
              Production Batch *
              <select
                required
                value={assignBatchId}
                onChange={(e) => {
                  setAssignBatchId(e.target.value);
                }}
              >
                <option value="">Select batch...</option>
                {openBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batchNumber} {b.product ? `— ${b.product.name}` : ''} (Target:{' '}
                    {b.targetQuantity})
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Artisan *
              <select
                required
                value={assignArtisanId}
                onChange={(e) => {
                  setAssignArtisanId(e.target.value);
                }}
              >
                <option value="">Select artisan...</option>
                {artisans.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.artisanCode} — {a.fullName} {a.cluster ? `(${a.cluster.code})` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Assigned Quantity *
              <input
                type="number"
                min="1"
                step="0.001"
                required
                value={assignQty}
                onChange={(e) => {
                  setAssignQty(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn" disabled={!assignBatchId || !assignArtisanId}>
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
          <h3 style={{ marginTop: 0 }}>Record Completed Work Log</h3>
          <div className="form-grid">
            <label className="field">
              Work Assignment *
              <select
                required
                value={logAssignmentId}
                onChange={(e) => {
                  setLogAssignmentId(e.target.value);
                }}
              >
                <option value="">Select assignment...</option>
                {assignments
                  .filter((a) => a.status !== 'COMPLETED' && a.status !== 'CANCELLED')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.productionBatch.batchNumber} — {a.artisan.fullName} (Assigned:{' '}
                      {a.assignedQuantity})
                    </option>
                  ))}
              </select>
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
                type="number"
                min="0.001"
                step="0.001"
                required
                value={logQty}
                onChange={(e) => {
                  setLogQty(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Hours Worked
              <input
                type="number"
                min="0.5"
                step="0.5"
                value={logHours}
                onChange={(e) => {
                  setLogHours(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Notes
              <input
                value={logNotes}
                onChange={(e) => {
                  setLogNotes(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn" disabled={!logAssignmentId}>
            Record Work Log
          </button>
        </form>
      )}

      <div className="card">
        {tab === 'plans' && (
          <DataTable
            columns={[
              { key: 'num', header: 'Plan #', render: (r) => <strong>{r.planNumber}</strong> },
              {
                key: 'cluster',
                header: 'Cluster',
                render: (r) => (r.cluster ? `${r.cluster.code} — ${r.cluster.name}` : 'All'),
              },
              {
                key: 'so',
                header: 'Sales Order',
                render: (r) => r.salesOrder?.orderNumber ?? 'Stock Build',
              },
              { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
              { key: 'batches', header: 'Batches', render: (r) => r.batches.length },
              ...(canWrite
                ? [
                    {
                      key: 'act',
                      header: 'Workflow',
                      render: (r: ProductionPlan) => (
                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                          {r.status === 'DRAFT' && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                void handlePlanStatus(r.id, 'SCHEDULED');
                              }}
                            >
                              Schedule
                            </button>
                          )}
                          {r.status === 'SCHEDULED' && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                void handlePlanStatus(r.id, 'IN_PROGRESS');
                              }}
                            >
                              Start Plan
                            </button>
                          )}
                          {r.status === 'IN_PROGRESS' && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                void handlePlanStatus(r.id, 'COMPLETED');
                              }}
                            >
                              Complete
                            </button>
                          )}
                        </div>
                      ),
                    },
                  ]
                : []),
            ]}
            rows={plans}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
          />
        )}

        {tab === 'batches' && (
          <DataTable
            columns={[
              { key: 'num', header: 'Batch #', render: (r) => <strong>{r.batchNumber}</strong> },
              { key: 'prod', header: 'Product', render: (r) => r.product?.name ?? '-' },
              { key: 'cl', header: 'Cluster', render: (r) => r.cluster?.name ?? '-' },
              {
                key: 'prog',
                header: 'Output Progress',
                render: (r) => {
                  const t = Number(r.targetQuantity || 0);
                  const p = Number(r.producedQuantity || 0);
                  const pct = t > 0 ? Math.round((p / t) * 100) : 0;
                  return (
                    <div style={{ minWidth: '160px' }}>
                      <ProgressBarRow
                        label={`${r.producedQuantity} / ${r.targetQuantity}`}
                        valueLabel={`${String(pct)}%`}
                        percent={pct}
                        tone={
                          r.status === 'HOLD'
                            ? 'warning'
                            : r.status === 'COMPLETED'
                              ? 'success'
                              : 'primary'
                        }
                      />
                    </div>
                  );
                },
              },
              { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
              ...(canWrite
                ? [
                    {
                      key: 'act',
                      header: 'Controls',
                      render: (r: ProductionBatch) => (
                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                          {(r.status === 'PLANNED' || r.status === 'HOLD') && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                void handleBatchStatus(r.id, 'IN_PROGRESS');
                              }}
                            >
                              {r.status === 'HOLD' ? 'Resume' : 'Start'}
                            </button>
                          )}
                          {r.status === 'IN_PROGRESS' && (
                            <>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  void handleBatchStatus(r.id, 'HOLD');
                                }}
                              >
                                Hold
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  void handleBatchStatus(r.id, 'COMPLETED');
                                }}
                              >
                                Complete
                              </button>
                            </>
                          )}
                        </div>
                      ),
                    },
                  ]
                : []),
            ]}
            rows={allBatches}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
          />
        )}

        {tab === 'assignments' && (
          <DataTable
            columns={[
              {
                key: 'batch',
                header: 'Batch #',
                render: (r) => <strong>{r.productionBatch.batchNumber}</strong>,
              },
              {
                key: 'prod',
                header: 'Product',
                render: (r) => r.productionBatch.product?.name ?? '-',
              },
              {
                key: 'art',
                header: 'Artisan',
                render: (r) => `${r.artisan.artisanCode} — ${r.artisan.fullName}`,
              },
              { key: 'qty', header: 'Assigned Qty', render: (r) => r.assignedQuantity },
              {
                key: 'logged',
                header: 'Logged Qty',
                render: (r) =>
                  (r.workLogs ?? [])
                    .reduce((sum, wl) => sum + Number(wl.quantityCompleted), 0)
                    .toString(),
              },
              { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
            ]}
            rows={assignments}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
          />
        )}

        {tab === 'work-logs' && (
          <DataTable
            columns={[
              { key: 'date', header: 'Work Date', render: (r) => r.workDate.slice(0, 10) },
              {
                key: 'batch',
                header: 'Batch #',
                render: (r) => <strong>{r.productionBatch.batchNumber}</strong>,
              },
              {
                key: 'art',
                header: 'Artisan',
                render: (r) => `${r.artisan.artisanCode} — ${r.artisan.fullName}`,
              },
              { key: 'qty', header: 'Completed Qty', render: (r) => r.quantityCompleted },
              { key: 'hrs', header: 'Hours', render: (r) => r.hoursWorked ?? '-' },
              { key: 'notes', header: 'Notes', render: (r) => r.notes ?? '-' },
            ]}
            rows={workLogs}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
          />
        )}
      </div>
    </div>
  );
}
