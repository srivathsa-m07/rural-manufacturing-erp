import { type SyntheticEvent, useCallback, useEffect, useState } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { downloadCsv, formatInr } from '../components/ui/csvExport.ts';
import { DataTable, type Column } from '../components/ui/DataTable.tsx';
import { Drawer } from '../components/ui/Drawer.tsx';
import { IconBom, IconDownload, IconPlus, IconSearch } from '../components/ui/Icons.tsx';
import { KpiCard } from '../components/ui/KpiCard.tsx';
import { HorizontalBarList } from '../components/ui/StatCharts.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';

interface ProductOpt {
  id: string;
  sku: string;
  name: string;
  standardUnitPrice: string;
}

interface RawMaterialOpt {
  id: string;
  sku: string;
  name: string;
  unitOfMeasure: string;
  standardUnitCost: string;
}

interface BomItemRow {
  id: string;
  productId: string;
  rawMaterialId: string;
  quantityPerUnit: string;
  wastagePercent: string;
  product: { id: string; sku: string; name: string; standardUnitPrice: string };
  rawMaterial: {
    id: string;
    sku: string;
    name: string;
    unitOfMeasure: string;
    standardUnitCost: string;
  };
}

interface BomRequirementRow {
  rawMaterialId: string;
  sku: string;
  name: string;
  unitOfMeasure: string;
  requiredQuantity: string;
  onHandQuantity: string;
  shortageQuantity: string;
}

export function BomPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('production:write');

  const [bomItems, setBomItems] = useState<BomItemRow[]>([]);
  const [products, setProducts] = useState<ProductOpt[]>([]);
  const [materials, setMaterials] = useState<RawMaterialOpt[]>([]);
  const [requirements, setRequirements] = useState<BomRequirementRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [simLoading, setSimLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [simProductId, setSimProductId] = useState('');
  const [simQty, setSimQty] = useState('100');

  // Add BOM Line drawer form
  const [addProdId, setAddProdId] = useState('');
  const [addMatId, setAddMatId] = useState('');
  const [addQtyPerUnit, setAddQtyPerUnit] = useState('1.5');
  const [addWastage, setAddWastage] = useState('5');

  const fetchAll = useCallback(async () => {
    const [bomRes, prodRes, matRes] = await Promise.all([
      apiRequest<BomItemRow[]>('/api/v1/bom'),
      apiRequest<ProductOpt[]>('/api/v1/products?pageSize=100').catch(() => ({
        data: [] as ProductOpt[],
      })),
      apiRequest<RawMaterialOpt[]>('/api/v1/inventory/raw-materials').catch(() => ({
        data: [] as RawMaterialOpt[],
      })),
    ]);
    return {
      bomItems: bomRes.data,
      products: prodRes.data,
      materials: matRes.data,
    };
  }, []);

  const applyBundle = useCallback(
    (bundle: { bomItems: BomItemRow[]; products: ProductOpt[]; materials: RawMaterialOpt[] }) => {
      setBomItems(bundle.bomItems);
      setProducts(bundle.products);
      setMaterials(bundle.materials);

      const firstProd = bundle.products[0]?.id ?? bundle.bomItems[0]?.productId ?? '';
      setSimProductId((prev) => prev || firstProd);
      setAddProdId((prev) => prev || firstProd);
      setAddMatId((prev) => prev || bundle.materials[0]?.id || '');
    },
    [],
  );

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      applyBundle(await fetchAll());
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load BOM catalog.');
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
          setError(err instanceof ApiClientError ? err.message : 'Failed to load BOM catalog.');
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

  async function handleSimulate(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    if (!simProductId) return;
    setSimLoading(true);
    setError(null);
    try {
      const res = await apiRequest<BomRequirementRow[]>(
        `/api/v1/bom/requirements?productId=${encodeURIComponent(simProductId)}&quantity=${encodeURIComponent(simQty)}`,
      );
      setRequirements(res.data);
    } catch (err: unknown) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to run BOM shortage calculation.',
      );
    } finally {
      setSimLoading(false);
    }
  }

  async function handleCreateBomItem(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/bom', {
        method: 'POST',
        body: JSON.stringify({
          productId: addProdId,
          rawMaterialId: addMatId,
          quantityPerUnit: addQtyPerUnit,
          wastagePercent: addWastage,
        }),
      });
      setDrawerOpen(false);
      setFeedback('BOM component recipe saved cleanly.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to add BOM rule.');
    } finally {
      setSubmitting(false);
    }
  }

  // Unit cost roll-up per product
  const costMap = new Map<
    string,
    { sku: string; name: string; sellingPrice: number; materialCost: number; lines: number }
  >();
  for (const item of bomItems) {
    const qty = Number(item.quantityPerUnit);
    const wastage = 1 + Number(item.wastagePercent) / 100;
    const unitCost = Number(item.rawMaterial.standardUnitCost);
    const lineCost = qty * wastage * unitCost;
    const existing = costMap.get(item.productId) ?? {
      sku: item.product.sku,
      name: item.product.name,
      sellingPrice: Number(item.product.standardUnitPrice),
      materialCost: 0,
      lines: 0,
    };
    existing.materialCost += lineCost;
    existing.lines += 1;
    costMap.set(item.productId, existing);
  }
  const marginRows = Array.from(costMap.values());

  const marginBars = marginRows.map((m) => {
    const grossMarginPct =
      m.sellingPrice > 0
        ? Math.round(((m.sellingPrice - m.materialCost) / m.sellingPrice) * 100)
        : 0;
    return {
      label: m.name,
      sublabel: `${m.sku} · Mat cost ${formatInr(m.materialCost)} vs ${formatInr(m.sellingPrice)}`,
      valueLabel: `${String(grossMarginPct)}% Gross Margin`,
      percent: grossMarginPct,
      color: grossMarginPct >= 40 ? '#1d6b4a' : '#b67213',
    };
  });

  const normalizedSearch = searchTerm.trim().toLowerCase();
  const filteredBom = bomItems.filter(
    (b) =>
      !normalizedSearch ||
      b.product.name.toLowerCase().includes(normalizedSearch) ||
      b.product.sku.toLowerCase().includes(normalizedSearch) ||
      b.rawMaterial.name.toLowerCase().includes(normalizedSearch),
  );

  const bomColumns: Column<BomItemRow>[] = [
    {
      key: 'prod',
      header: 'Finished Product',
      render: (b) => (
        <div>
          <span className="cell-title">{b.product.name}</span>
          <span className="cell-sub mono">{b.product.sku}</span>
        </div>
      ),
    },
    {
      key: 'mat',
      header: 'Raw Material Input',
      render: (b) => (
        <div>
          <span className="cell-title">{b.rawMaterial.name}</span>
          <span className="cell-sub mono">{b.rawMaterial.sku}</span>
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'Qty / Unit',
      render: (b) => (
        <strong className="mono">
          {b.quantityPerUnit} {b.rawMaterial.unitOfMeasure}
        </strong>
      ),
    },
    {
      key: 'wastage',
      header: 'Wastage Allowance',
      render: (b) => <span className="mono">{b.wastagePercent}%</span>,
    },
    {
      key: 'cost',
      header: 'Est. Line Cost / Unit',
      render: (b) => {
        const c =
          Number(b.quantityPerUnit) *
          (1 + Number(b.wastagePercent) / 100) *
          Number(b.rawMaterial.standardUnitCost);
        return <strong className="mono">{formatInr(c)}</strong>;
      },
    },
  ];

  return (
    <div>
      <div className="page-head">
        <div>
          <span className="page-eyebrow">
            <IconBom size={12} /> Engineering &amp; Unit Economics
          </span>
          <h1>Bill of Materials &amp; Costing</h1>
          <p className="page-subtitle">
            Analyze craft recipe material costs, gross margins, and simulate stock shortages before
            batch launch.
          </p>
        </div>

        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              downloadCsv(
                'kottravai-bom-recipes.csv',
                ['Product SKU', 'Product', 'Raw Material', 'Qty/Unit', 'UOM', 'Wastage %'],
                filteredBom.map((b) => [
                  b.product.sku,
                  b.product.name,
                  b.rawMaterial.name,
                  b.quantityPerUnit,
                  b.rawMaterial.unitOfMeasure,
                  b.wastagePercent,
                ]),
              );
            }}
          >
            <IconDownload size={15} /> Export BOM CSV
          </button>
          {canWrite && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setDrawerOpen(true);
              }}
            >
              <IconPlus size={15} /> Add BOM Component
            </button>
          )}
        </div>
      </div>

      <AlertBanner kind="error" message={error} />
      <AlertBanner kind="success" message={feedback} />

      <div className="kpi-grid">
        <KpiCard
          label="Configured BOM Rules"
          tone="brand"
          icon={<IconBom size={16} />}
          value={bomItems.length}
          sub={`Covering ${String(marginRows.length)} finished craft SKUs`}
        />
        <KpiCard
          label="Avg Material Margin"
          tone="success"
          value={
            marginBars.length > 0
              ? `${String(Math.round(marginBars.reduce((s, r) => s + r.percent, 0) / marginBars.length))}%`
              : '—'
          }
          sub="Selling price minus raw input cost"
        />
        <KpiCard
          label="Cataloged Raw Inputs"
          value={materials.length}
          sub="With standard INR unit costing"
        />
      </div>

      <div className="charts-grid">
        <section className="panel" style={{ marginBottom: 0 }}>
          <div className="panel-head">
            <div>
              <h3>Product Unit Margin Breakdown</h3>
              <p>Gross margin after raw material consumption &amp; wastage allowance</p>
            </div>
          </div>
          <HorizontalBarList
            items={marginBars}
            emptyLabel="Add BOM rules to inspect unit margins."
          />
        </section>

        <section className="panel" style={{ marginBottom: 0 }}>
          <div className="panel-head">
            <div>
              <h3>Production Shortage Simulator</h3>
              <p>Check exact raw material sufficiency before scheduling a batch run</p>
            </div>
          </div>
          <form
            className="form-grid"
            style={{ marginBottom: '0.9rem' }}
            onSubmit={(e) => {
              void handleSimulate(e);
            }}
          >
            <div>
              <label htmlFor="sim-prod">Craft Product SKU</label>
              <select
                id="sim-prod"
                value={simProductId}
                onChange={(e) => {
                  setSimProductId(e.target.value);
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
              <label htmlFor="sim-qty">Batch Target Qty</label>
              <input
                id="sim-qty"
                type="number"
                min="1"
                step="1"
                required
                value={simQty}
                onChange={(e) => {
                  setSimQty(e.target.value);
                }}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <button type="submit" className="btn" disabled={simLoading || !simProductId}>
                {simLoading ? 'Checking...' : 'Check Shortages'}
              </button>
            </div>
          </form>

          {requirements.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Material</th>
                    <th>Required</th>
                    <th>On Hand</th>
                    <th>Shortage</th>
                  </tr>
                </thead>
                <tbody>
                  {requirements.map((r) => (
                    <tr key={r.rawMaterialId}>
                      <td>
                        <span className="cell-title">{r.name}</span>
                        <span className="cell-sub mono">{r.sku}</span>
                      </td>
                      <td className="mono">
                        {r.requiredQuantity} {r.unitOfMeasure}
                      </td>
                      <td className="mono">
                        {r.onHandQuantity} {r.unitOfMeasure}
                      </td>
                      <td>
                        {Number(r.shortageQuantity) > 0 ? (
                          <span className="badge badge-danger">
                            Short {r.shortageQuantity} {r.unitOfMeasure}
                          </span>
                        ) : (
                          <StatusBadge status="ACTIVE" />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="panel" style={{ marginTop: '1.15rem' }}>
        <div className="filter-toolbar">
          <div className="filter-toolbar-left">
            <div className="input-icon-wrap">
              <IconSearch size={15} />
              <input
                type="search"
                aria-label="Filter BOM lines"
                placeholder="Search BOM rules by product or raw material..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                }}
              />
            </div>
          </div>
          <span className="muted" style={{ fontSize: '0.82rem' }}>
            {filteredBom.length} BOM recipe lines
          </span>
        </div>

        <DataTable
          columns={bomColumns}
          rows={filteredBom}
          rowKey={(b) => b.id}
          loading={loading}
          error={null}
          emptyMessage="No Bill of Materials rules configured yet."
        />
      </section>

      <Drawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
        }}
        title="Add BOM Recipe Line"
        subtitle="Link raw craft input and standard wastage allowance to a product SKU."
        icon={<IconBom size={18} />}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setDrawerOpen(false);
              }}
            >
              Cancel
            </button>
            <button type="submit" form="bom-form" className="btn" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save BOM Line'}
            </button>
          </>
        }
      >
        <form
          id="bom-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleCreateBomItem(e);
          }}
        >
          <div>
            <label htmlFor="bom-prod">Finished Product SKU</label>
            <select
              id="bom-prod"
              required
              value={addProdId}
              onChange={(e) => {
                setAddProdId(e.target.value);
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
            <label htmlFor="bom-mat">Raw Material Component</label>
            <select
              id="bom-mat"
              required
              value={addMatId}
              onChange={(e) => {
                setAddMatId(e.target.value);
              }}
            >
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.sku}) — {m.unitOfMeasure}
                </option>
              ))}
            </select>
          </div>
          <div className="form-grid">
            <div>
              <label htmlFor="bom-qty">Quantity per Product Unit</label>
              <input
                id="bom-qty"
                type="number"
                step="0.001"
                min="0.001"
                required
                value={addQtyPerUnit}
                onChange={(e) => {
                  setAddQtyPerUnit(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="bom-wastage">Process Wastage (%)</label>
              <input
                id="bom-wastage"
                type="number"
                step="0.1"
                min="0"
                required
                value={addWastage}
                onChange={(e) => {
                  setAddWastage(e.target.value);
                }}
              />
            </div>
          </div>
        </form>
      </Drawer>
    </div>
  );
}
