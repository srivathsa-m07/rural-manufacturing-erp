import { type SyntheticEvent, useCallback, useEffect, useState } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { downloadCsv, suggestDocCode } from '../components/ui/csvExport.ts';
import { DataTable, type Column } from '../components/ui/DataTable.tsx';
import { DocumentAttachmentsPanel } from '../components/ui/DocumentAttachmentsPanel.tsx';
import { Drawer } from '../components/ui/Drawer.tsx';
import {
  IconDownload,
  IconEye,
  IconPlus,
  IconProduction,
  IconSearch,
} from '../components/ui/Icons.tsx';
import { KpiCard } from '../components/ui/KpiCard.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';

interface ProductionBatch {
  id: string;
  batchNumber: string;
  status: string;
  targetQuantity: string;
  producedQuantity: string;
  product: { id: string; sku: string; name: string };
  cluster?: { id: string; code: string; name: string } | null;
}

interface ProductionPlan {
  id: string;
  planNumber: string;
  status: string;
  plannedStartDate: string | null;
  plannedEndDate: string | null;
  notes: string | null;
  cluster?: { id: string; code: string; name: string } | null;
  salesOrder?: { id: string; orderNumber: string } | null;
  batches: ProductionBatch[];
}

interface WorkAssignment {
  id: string;
  assignedQuantity: string;
  status: string;
  assignedAt: string;
  artisan: { id: string; artisanCode: string; fullName: string };
  productionBatch: {
    id: string;
    batchNumber: string;
    product: { sku: string; name: string };
    cluster?: { code: string; name: string } | null;
  };
  workLogs: Array<{ id: string; quantityCompleted: string }>;
}

interface WorkLog {
  id: string;
  workDate: string;
  quantityCompleted: string;
  hoursWorked: string | null;
  notes: string | null;
  artisan: { id: string; artisanCode: string; fullName: string };
  productionBatch: { id: string; batchNumber: string };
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
interface ArtisanOpt {
  id: string;
  artisanCode: string;
  fullName: string;
}
interface RawMatOpt {
  id: string;
  sku: string;
  name: string;
  unitOfMeasure: string;
}
interface LocationOpt {
  id: string;
  code: string;
  name: string;
}

const NEXT_PLAN_STATUS: Readonly<Record<string, string | undefined>> = {
  DRAFT: 'SCHEDULED',
  SCHEDULED: 'IN_PROGRESS',
  IN_PROGRESS: 'COMPLETED',
};

const NEXT_BATCH_STATUS: Readonly<Record<string, string | undefined>> = {
  PLANNED: 'IN_PROGRESS',
  IN_PROGRESS: 'COMPLETED',
  HOLD: 'IN_PROGRESS',
};

type ProdTab = 'batches' | 'plans' | 'assignments' | 'logs';
type ProdDrawer = 'new-plan' | 'new-batch' | 'new-assign' | 'new-log' | 'inspect-batch' | null;

export function ProductionPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('production:write');

  const [tab, setTab] = useState<ProdTab>('batches');
  const [drawer, setDrawer] = useState<ProdDrawer>(null);
  const [selectedBatch, setSelectedBatch] = useState<ProductionBatch | null>(null);

  const [plans, setPlans] = useState<ProductionPlan[]>([]);
  const [assignments, setAssignments] = useState<WorkAssignment[]>([]);
  const [workLogs, setWorkLogs] = useState<WorkLog[]>([]);

  const [clusters, setClusters] = useState<ClusterOpt[]>([]);
  const [products, setProducts] = useState<ProductOpt[]>([]);
  const [artisans, setArtisans] = useState<ArtisanOpt[]>([]);
  const [materials, setMaterials] = useState<RawMatOpt[]>([]);
  const [locations, setLocations] = useState<LocationOpt[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Plan Form
  const [planNumber, setPlanNumber] = useState(() => suggestDocCode('PLAN'));
  const [planClusterId, setPlanClusterId] = useState('');
  const [planStartDate, setPlanStartDate] = useState('');
  const [planNotes, setPlanNotes] = useState('');

  // Batch Form
  const [batchNumber, setBatchNumber] = useState(() => suggestDocCode('BAT'));
  const [batchPlanId, setBatchPlanId] = useState('');
  const [batchProductId, setBatchProductId] = useState('');
  const [batchClusterId, setBatchClusterId] = useState('');
  const [batchTargetQty, setBatchTargetQty] = useState('50');

  // Assignment Form
  const [assignBatchId, setAssignBatchId] = useState('');
  const [assignArtisanId, setAssignArtisanId] = useState('');
  const [assignQty, setAssignQty] = useState('25');

  // Work Log Form
  const [logAssignmentId, setLogAssignmentId] = useState('');
  const [logDate, setLogDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [logQty, setLogQty] = useState('12');
  const [logHours, setLogHours] = useState('6');
  const [logNotes, setLogNotes] = useState('');

  // Issue Material Form inside Inspect Batch Drawer
  const [issueMatId, setIssueMatId] = useState('');
  const [issueLocId, setIssueLocId] = useState('');
  const [issueQty, setIssueQty] = useState('10');

  const fetchAll = useCallback(async () => {
    const [pRes, aRes, wRes, cRes, prodRes, artRes, matRes, locRes] = await Promise.all([
      apiRequest<ProductionPlan[]>('/api/v1/production/plans?pageSize=100'),
      apiRequest<WorkAssignment[]>('/api/v1/production/assignments?pageSize=100'),
      apiRequest<WorkLog[]>('/api/v1/production/work-logs?pageSize=100'),
      apiRequest<ClusterOpt[]>('/api/v1/org/clusters'),
      apiRequest<ProductOpt[]>('/api/v1/products?pageSize=100').catch(() => ({
        data: [] as ProductOpt[],
      })),
      apiRequest<ArtisanOpt[]>('/api/v1/artisans?pageSize=100').catch(() => ({
        data: [] as ArtisanOpt[],
      })),
      apiRequest<RawMatOpt[]>('/api/v1/inventory/raw-materials').catch(() => ({
        data: [] as RawMatOpt[],
      })),
      apiRequest<LocationOpt[]>('/api/v1/org/locations').catch(() => ({
        data: [] as LocationOpt[],
      })),
    ]);
    return {
      plans: pRes.data,
      assignments: aRes.data,
      workLogs: wRes.data,
      clusters: cRes.data,
      products: prodRes.data,
      artisans: artRes.data,
      materials: matRes.data,
      locations: locRes.data,
    };
  }, []);

  const applyBundle = useCallback(
    (bundle: {
      plans: ProductionPlan[];
      assignments: WorkAssignment[];
      workLogs: WorkLog[];
      clusters: ClusterOpt[];
      products: ProductOpt[];
      artisans: ArtisanOpt[];
      materials: RawMatOpt[];
      locations: LocationOpt[];
    }) => {
      setPlans(bundle.plans);
      setAssignments(bundle.assignments);
      setWorkLogs(bundle.workLogs);
      setClusters(bundle.clusters);
      setProducts(bundle.products);
      setArtisans(bundle.artisans);
      setMaterials(bundle.materials);
      setLocations(bundle.locations);

      const allBatches = bundle.plans.flatMap((p) => p.batches);
      setPlanClusterId((prev) => prev || bundle.clusters[0]?.id || '');
      setBatchPlanId((prev) => prev || bundle.plans[0]?.id || '');
      setBatchProductId((prev) => prev || bundle.products[0]?.id || '');
      setBatchClusterId((prev) => prev || bundle.clusters[0]?.id || '');
      setAssignBatchId((prev) => prev || allBatches[0]?.id || '');
      setAssignArtisanId((prev) => prev || bundle.artisans[0]?.id || '');
      setLogAssignmentId((prev) => prev || bundle.assignments[0]?.id || '');
      setIssueMatId((prev) => prev || bundle.materials[0]?.id || '');
      setIssueLocId((prev) => prev || bundle.locations[0]?.id || '');
      setSelectedBatch((prev) =>
        prev ? (allBatches.find((b) => b.id === prev.id) ?? prev) : null,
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
      setError(err instanceof ApiClientError ? err.message : 'Failed to load production floor.');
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
          setError(
            err instanceof ApiClientError ? err.message : 'Failed to load production floor.',
          );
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

  async function handleCreatePlan(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/production/plans', {
        method: 'POST',
        body: JSON.stringify({
          planNumber,
          clusterId: planClusterId || undefined,
          plannedStartDate: planStartDate || undefined,
          notes: planNotes || undefined,
        }),
      });
      setPlanNumber(suggestDocCode('PLAN'));
      setPlanNotes('');
      setDrawer(null);
      setFeedback('Production plan scheduled.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create plan.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateBatch(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/production/batches', {
        method: 'POST',
        body: JSON.stringify({
          batchNumber,
          productionPlanId: batchPlanId,
          productId: batchProductId,
          clusterId: batchClusterId || undefined,
          targetQuantity: batchTargetQty,
        }),
      });
      setBatchNumber(suggestDocCode('BAT'));
      setDrawer(null);
      setFeedback('Production batch launched.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create batch.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTransitionPlan(id: string, status: string): Promise<void> {
    setError(null);
    try {
      await apiRequest(`/api/v1/production/plans/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setFeedback(`Plan transitioned to ${status.replaceAll('_', ' ')}.`);
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update plan.');
    }
  }

  async function handleTransitionBatch(id: string, status: string): Promise<void> {
    setError(null);
    try {
      await apiRequest(`/api/v1/production/batches/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setFeedback(`Batch status updated to ${status.replaceAll('_', ' ')}.`);
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update batch.');
    }
  }

  async function handleIssueMaterial(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    if (!selectedBatch) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/production/batches/${selectedBatch.id}/issue-material`, {
        method: 'POST',
        body: JSON.stringify({
          rawMaterialId: issueMatId,
          locationId: issueLocId,
          quantity: issueQty,
        }),
      });
      setFeedback(`Raw material issued to ${selectedBatch.batchNumber}.`);
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to issue material.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateAssignment(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/production/assignments', {
        method: 'POST',
        body: JSON.stringify({
          productionBatchId: assignBatchId,
          artisanId: assignArtisanId,
          assignedQuantity: assignQty,
        }),
      });
      setDrawer(null);
      setFeedback('Craftsperson assigned to batch.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create assignment.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordWorkLog(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/production/work-logs', {
        method: 'POST',
        body: JSON.stringify({
          workAssignmentId: logAssignmentId,
          workDate: logDate,
          quantityCompleted: logQty,
          hoursWorked: logHours || undefined,
          notes: logNotes || undefined,
        }),
      });
      setLogNotes('');
      setDrawer(null);
      setFeedback('Artisan production output logged.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to log work output.');
    } finally {
      setSubmitting(false);
    }
  }

  const allBatches = plans.flatMap((p) => p.batches);
  const totalTarget = allBatches.reduce((s, b) => s + Number(b.targetQuantity), 0);
  const totalProduced = allBatches.reduce((s, b) => s + Number(b.producedQuantity), 0);
  const completedCount = allBatches.filter((b) => b.status === 'COMPLETED').length;

  const normalizedSearch = searchTerm.trim().toLowerCase();
  const filteredBatches = allBatches.filter((b) => {
    const matchesStatus = statusFilter === 'ALL' || b.status === statusFilter;
    const matchesQuery =
      !normalizedSearch ||
      b.batchNumber.toLowerCase().includes(normalizedSearch) ||
      b.product.name.toLowerCase().includes(normalizedSearch) ||
      (b.cluster?.name ?? '').toLowerCase().includes(normalizedSearch);
    return matchesStatus && matchesQuery;
  });

  const filteredPlans = plans.filter(
    (p) =>
      !normalizedSearch ||
      p.planNumber.toLowerCase().includes(normalizedSearch) ||
      (p.cluster?.name ?? '').toLowerCase().includes(normalizedSearch),
  );

  const batchColumns: Column<ProductionBatch>[] = [
    {
      key: 'batch',
      header: 'Batch #',
      render: (b) => <strong className="mono">{b.batchNumber}</strong>,
    },
    {
      key: 'product',
      header: 'Craft SKU',
      render: (b) => (
        <div>
          <span className="cell-title">{b.product.name}</span>
          <span className="cell-sub mono">{b.product.sku}</span>
        </div>
      ),
    },
    {
      key: 'cluster',
      header: 'Cluster Hub',
      render: (b) => b.cluster?.name ?? 'Central',
    },
    {
      key: 'progress',
      header: 'Output Progress',
      render: (b) => {
        const target = Number(b.targetQuantity);
        const prod = Number(b.producedQuantity);
        const pct = target > 0 ? Math.min(100, Math.round((prod / target) * 100)) : 0;
        return (
          <div style={{ minWidth: 145 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.78rem',
                marginBottom: '0.25rem',
              }}
            >
              <span className="mono">
                {prod} / {target}
              </span>
              <strong>{pct}%</strong>
            </div>
            <div className="hbar-track" style={{ height: 6 }}>
              <div
                className="hbar-fill"
                style={{ width: `${String(pct)}%`, backgroundColor: '#1d6b4a' }}
              />
            </div>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (b) => <StatusBadge status={b.status} />,
    },
    {
      key: 'act',
      header: 'Actions',
      render: (b) => {
        const next = NEXT_BATCH_STATUS[b.status];
        return (
          <div className="row-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setSelectedBatch(b);
                setDrawer('inspect-batch');
              }}
            >
              <IconEye size={13} /> Issue / Docs
            </button>
            {canWrite && next && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  void handleTransitionBatch(b.id, next);
                }}
              >
                {next.replaceAll('_', ' ')}
              </button>
            )}
          </div>
        );
      },
    },
  ];

  const planColumns: Column<ProductionPlan>[] = [
    {
      key: 'plan',
      header: 'Plan #',
      render: (p) => <strong className="mono">{p.planNumber}</strong>,
    },
    { key: 'cluster', header: 'Cluster Hub', render: (p) => p.cluster?.name ?? 'All Hubs' },
    {
      key: 'so',
      header: 'Linked Order',
      render: (p) =>
        p.salesOrder ? <span className="mono">{p.salesOrder.orderNumber}</span> : '—',
    },
    { key: 'batches', header: 'Batches', render: (p) => p.batches.length },
    { key: 'status', header: 'Status', render: (p) => <StatusBadge status={p.status} /> },
    {
      key: 'act',
      header: 'Actions',
      render: (p) => {
        const next = NEXT_PLAN_STATUS[p.status];
        return canWrite && next ? (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              void handleTransitionPlan(p.id, next);
            }}
          >
            Mark {next.replaceAll('_', ' ')}
          </button>
        ) : null;
      },
    },
  ];

  const assignColumns: Column<WorkAssignment>[] = [
    {
      key: 'artisan',
      header: 'Craftsperson',
      render: (a) => (
        <div>
          <span className="cell-title">{a.artisan.fullName}</span>
          <span className="cell-sub mono">{a.artisan.artisanCode}</span>
        </div>
      ),
    },
    {
      key: 'batch',
      header: 'Batch & SKU',
      render: (a) => (
        <div>
          <span className="cell-title mono">{a.productionBatch.batchNumber}</span>
          <span className="cell-sub">{a.productionBatch.product.name}</span>
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'Assigned / Logged',
      render: (a) => {
        const logged = a.workLogs.reduce((s, l) => s + Number(l.quantityCompleted), 0);
        return (
          <span className="mono">
            {logged} / {a.assignedQuantity} units
          </span>
        );
      },
    },
    { key: 'status', header: 'Status', render: (a) => <StatusBadge status={a.status} /> },
  ];

  const logColumns: Column<WorkLog>[] = [
    {
      key: 'date',
      header: 'Work Date',
      render: (l) => new Date(l.workDate).toLocaleDateString(),
    },
    {
      key: 'art',
      header: 'Artisan',
      render: (l) => (
        <div>
          <span className="cell-title">{l.artisan.fullName}</span>
          <span className="cell-sub mono">{l.artisan.artisanCode}</span>
        </div>
      ),
    },
    {
      key: 'bat',
      header: 'Batch #',
      render: (l) => <span className="mono">{l.productionBatch.batchNumber}</span>,
    },
    {
      key: 'qty',
      header: 'Completed Qty',
      render: (l) => <strong className="mono">{l.quantityCompleted}</strong>,
    },
    {
      key: 'hrs',
      header: 'Hours',
      render: (l) => (l.hoursWorked ? `${l.hoursWorked} hrs` : '—'),
    },
  ];

  return (
    <div>
      <div className="page-head">
        <div>
          <span className="page-eyebrow">
            <IconProduction size={12} /> Shop-Floor Execution
          </span>
          <h1>Production Plans &amp; Cluster Batches</h1>
          <p className="page-subtitle">
            Schedule workshop batches, issue raw materials cleanly to floor lines, and record
            artisan output.
          </p>
        </div>

        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              downloadCsv(
                'kottravai-production-batches.csv',
                ['Batch Number', 'Product', 'Cluster', 'Target Qty', 'Produced Qty', 'Status'],
                filteredBatches.map((b) => [
                  b.batchNumber,
                  b.product.name,
                  b.cluster?.name ?? 'Central',
                  b.targetQuantity,
                  b.producedQuantity,
                  b.status,
                ]),
              );
            }}
          >
            <IconDownload size={15} /> Export CSV
          </button>
          {canWrite && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setDrawer('new-log');
                }}
              >
                <IconPlus size={15} /> Log Output
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setDrawer('new-assign');
                }}
              >
                <IconPlus size={15} /> Assign Artisan
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setDrawer('new-plan');
                }}
              >
                <IconPlus size={15} /> New Plan
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setDrawer('new-batch');
                }}
              >
                <IconPlus size={15} /> Launch Batch
              </button>
            </>
          )}
        </div>
      </div>

      <AlertBanner kind="error" message={error} />
      <AlertBanner kind="success" message={feedback} />

      <div className="kpi-grid">
        <KpiCard
          label="Active Production Plans"
          tone="brand"
          icon={<IconProduction size={16} />}
          value={plans.length}
          sub={`${String(allBatches.length)} total batches linked`}
        />
        <KpiCard
          label="Batch Output Progress"
          tone="success"
          value={`${String(totalProduced)} / ${String(totalTarget)}`}
          sub={`${String(completedCount)} batches completed`}
        />
        <KpiCard
          label="Workshop Assignments"
          value={assignments.length}
          sub="Artisan tasks assigned"
        />
        <KpiCard
          label="Verified Output Logs"
          value={workLogs.length}
          sub="Daily craft completions"
        />
      </div>

      <div className="pill-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'batches'}
          className={`pill-tab ${tab === 'batches' ? 'active' : ''}`}
          onClick={() => {
            setTab('batches');
          }}
        >
          Production Batches <span className="pill-count">{allBatches.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'plans'}
          className={`pill-tab ${tab === 'plans' ? 'active' : ''}`}
          onClick={() => {
            setTab('plans');
          }}
        >
          Production Plans <span className="pill-count">{plans.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'assignments'}
          className={`pill-tab ${tab === 'assignments' ? 'active' : ''}`}
          onClick={() => {
            setTab('assignments');
          }}
        >
          Assignments <span className="pill-count">{assignments.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'logs'}
          className={`pill-tab ${tab === 'logs' ? 'active' : ''}`}
          onClick={() => {
            setTab('logs');
          }}
        >
          Work Logs <span className="pill-count">{workLogs.length}</span>
        </button>
      </div>

      <section className="panel">
        <div className="filter-toolbar">
          <div className="filter-toolbar-left">
            <div className="input-icon-wrap">
              <IconSearch size={15} />
              <input
                type="search"
                aria-label="Filter production records"
                placeholder="Search batch #, plan #, craft SKU, or hub..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                }}
              />
            </div>
            {tab === 'batches' && (
              <select
                className="filter-select"
                aria-label="Filter batch status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                }}
              >
                <option value="ALL">All Batch Statuses</option>
                <option value="PLANNED">Planned</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="COMPLETED">Completed</option>
                <option value="HOLD">On Hold</option>
              </select>
            )}
          </div>
        </div>

        {tab === 'batches' && (
          <DataTable
            columns={batchColumns}
            rows={filteredBatches}
            rowKey={(b) => b.id}
            loading={loading}
            error={null}
            emptyMessage="No production batches match your filters."
          />
        )}
        {tab === 'plans' && (
          <DataTable
            columns={planColumns}
            rows={filteredPlans}
            rowKey={(p) => p.id}
            loading={loading}
            error={null}
            emptyMessage="No production plans created yet."
          />
        )}
        {tab === 'assignments' && (
          <DataTable
            columns={assignColumns}
            rows={assignments}
            rowKey={(a) => a.id}
            loading={loading}
            error={null}
            emptyMessage="No artisan assignments recorded yet."
          />
        )}
        {tab === 'logs' && (
          <DataTable
            columns={logColumns}
            rows={workLogs}
            rowKey={(l) => l.id}
            loading={loading}
            error={null}
            emptyMessage="No artisan work logs recorded yet."
          />
        )}
      </section>

      {/* Drawer: New Plan */}
      <Drawer
        open={drawer === 'new-plan'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Schedule Production Plan"
        subtitle="Define manufacturing cluster and start horizon."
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
            <button type="submit" form="plan-form" className="btn" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create Plan'}
            </button>
          </>
        }
      >
        <form
          id="plan-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleCreatePlan(e);
          }}
        >
          <div className="form-grid">
            <div>
              <label htmlFor="pl-num">Plan Number</label>
              <input
                id="pl-num"
                className="mono"
                required
                value={planNumber}
                onChange={(e) => {
                  setPlanNumber(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="pl-start">Planned Start</label>
              <input
                id="pl-start"
                type="date"
                value={planStartDate}
                onChange={(e) => {
                  setPlanStartDate(e.target.value);
                }}
              />
            </div>
          </div>
          <div>
            <label htmlFor="pl-cluster">Manufacturing Cluster</label>
            <select
              id="pl-cluster"
              value={planClusterId}
              onChange={(e) => {
                setPlanClusterId(e.target.value);
              }}
            >
              {clusters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="pl-notes">Workshop Notes</label>
            <textarea
              id="pl-notes"
              rows={2}
              value={planNotes}
              onChange={(e) => {
                setPlanNotes(e.target.value);
              }}
            />
          </div>
        </form>
      </Drawer>

      {/* Drawer: Launch Batch */}
      <Drawer
        open={drawer === 'new-batch'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Launch Production Batch"
        subtitle="Bind craft SKU and target units to a scheduled plan."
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
            <button type="submit" form="batch-form" className="btn" disabled={submitting}>
              {submitting ? 'Launching...' : 'Launch Batch'}
            </button>
          </>
        }
      >
        <form
          id="batch-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleCreateBatch(e);
          }}
        >
          <div className="form-grid">
            <div>
              <label htmlFor="b-num">Batch Number</label>
              <input
                id="b-num"
                className="mono"
                required
                value={batchNumber}
                onChange={(e) => {
                  setBatchNumber(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="b-qty">Target Quantity</label>
              <input
                id="b-qty"
                type="number"
                step="1"
                min="1"
                required
                value={batchTargetQty}
                onChange={(e) => {
                  setBatchTargetQty(e.target.value);
                }}
              />
            </div>
          </div>
          <div>
            <label htmlFor="b-plan">Production Plan</label>
            <select
              id="b-plan"
              required
              value={batchPlanId}
              onChange={(e) => {
                setBatchPlanId(e.target.value);
              }}
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.planNumber} ({p.cluster?.code ?? 'ALL'})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="b-prod">Product SKU</label>
            <select
              id="b-prod"
              required
              value={batchProductId}
              onChange={(e) => {
                setBatchProductId(e.target.value);
              }}
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="b-cluster">Assigned Cluster Hub</label>
            <select
              id="b-cluster"
              value={batchClusterId}
              onChange={(e) => {
                setBatchClusterId(e.target.value);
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

      {/* Drawer: Assign Artisan */}
      <Drawer
        open={drawer === 'new-assign'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Assign Artisan to Batch"
        subtitle="Allocate production quota to an active craftsperson."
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
            <button type="submit" form="assign-form" className="btn" disabled={submitting}>
              {submitting ? 'Assigning...' : 'Assign Work'}
            </button>
          </>
        }
      >
        <form
          id="assign-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleCreateAssignment(e);
          }}
        >
          <div>
            <label htmlFor="as-bat">Batch</label>
            <select
              id="as-bat"
              required
              value={assignBatchId}
              onChange={(e) => {
                setAssignBatchId(e.target.value);
              }}
            >
              {allBatches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batchNumber} — {b.product.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="as-art">Artisan</label>
            <select
              id="as-art"
              required
              value={assignArtisanId}
              onChange={(e) => {
                setAssignArtisanId(e.target.value);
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
            <label htmlFor="as-qty">Assigned Units</label>
            <input
              id="as-qty"
              type="number"
              step="1"
              min="1"
              required
              value={assignQty}
              onChange={(e) => {
                setAssignQty(e.target.value);
              }}
            />
          </div>
        </form>
      </Drawer>

      {/* Drawer: Record Work Log */}
      <Drawer
        open={drawer === 'new-log'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Log Artisan Production Output"
        subtitle="Updates completed batch quantities & workshop productivity."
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
            <button type="submit" form="log-form" className="btn" disabled={submitting}>
              {submitting ? 'Logging...' : 'Save Work Log'}
            </button>
          </>
        }
      >
        <form
          id="log-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleRecordWorkLog(e);
          }}
        >
          <div>
            <label htmlFor="wl-as">Work Assignment</label>
            <select
              id="wl-as"
              required
              value={logAssignmentId}
              onChange={(e) => {
                setLogAssignmentId(e.target.value);
              }}
            >
              {assignments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.artisan.fullName} · {a.productionBatch.batchNumber} (Target{' '}
                  {a.assignedQuantity})
                </option>
              ))}
            </select>
          </div>
          <div className="form-grid">
            <div>
              <label htmlFor="wl-date">Work Date</label>
              <input
                id="wl-date"
                type="date"
                required
                value={logDate}
                onChange={(e) => {
                  setLogDate(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="wl-qty">Units Completed</label>
              <input
                id="wl-qty"
                type="number"
                step="1"
                min="1"
                required
                value={logQty}
                onChange={(e) => {
                  setLogQty(e.target.value);
                }}
              />
            </div>
          </div>
          <div>
            <label htmlFor="wl-hrs">Hours Worked</label>
            <input
              id="wl-hrs"
              type="number"
              step="0.5"
              min="0.5"
              value={logHours}
              onChange={(e) => {
                setLogHours(e.target.value);
              }}
            />
          </div>
          <div>
            <label htmlFor="wl-notes">Notes</label>
            <input
              id="wl-notes"
              value={logNotes}
              onChange={(e) => {
                setLogNotes(e.target.value);
              }}
            />
          </div>
        </form>
      </Drawer>

      {/* Drawer: Inspect Batch -> Issue Materials & Proof Docs */}
      <Drawer
        open={drawer === 'inspect-batch' && selectedBatch !== null}
        onClose={() => {
          setDrawer(null);
        }}
        size="lg"
        title={selectedBatch ? `Batch ${selectedBatch.batchNumber}` : 'Batch Workspace'}
        subtitle={
          selectedBatch
            ? `${selectedBatch.product.name} · ${selectedBatch.cluster?.name ?? 'Central'}`
            : ''
        }
      >
        {selectedBatch && (
          <div className="form-stack">
            {canWrite &&
              selectedBatch.status !== 'COMPLETED' &&
              selectedBatch.status !== 'CANCELLED' && (
                <section className="panel" style={{ marginBottom: 0 }}>
                  <div className="panel-head">
                    <div>
                      <h3>Issue Raw Material to Batch</h3>
                      <p>Deducts BOM inputs cleanly from cluster warehouse balance.</p>
                    </div>
                  </div>
                  <form
                    className="form-stack"
                    onSubmit={(e) => {
                      void handleIssueMaterial(e);
                    }}
                  >
                    <div>
                      <label htmlFor="im-mat">Raw Material</label>
                      <select
                        id="im-mat"
                        required
                        value={issueMatId}
                        onChange={(e) => {
                          setIssueMatId(e.target.value);
                        }}
                      >
                        {materials.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.sku})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="form-grid">
                      <div>
                        <label htmlFor="im-loc">Source Warehouse</label>
                        <select
                          id="im-loc"
                          required
                          value={issueLocId}
                          onChange={(e) => {
                            setIssueLocId(e.target.value);
                          }}
                        >
                          {locations.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.name} ({l.code})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="im-qty">Issue Quantity</label>
                        <input
                          id="im-qty"
                          type="number"
                          step="0.01"
                          min="0.01"
                          required
                          value={issueQty}
                          onChange={(e) => {
                            setIssueQty(e.target.value);
                          }}
                        />
                      </div>
                    </div>
                    <button type="submit" className="btn" disabled={submitting}>
                      {submitting ? 'Issuing...' : 'Post Material Issue'}
                    </button>
                  </form>
                </section>
              )}

            <DocumentAttachmentsPanel
              entityType="ProductionBatch"
              entityId={selectedBatch.id}
              canWrite={canWrite}
            />
          </div>
        )}
      </Drawer>
    </div>
  );
}
