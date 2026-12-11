import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { DataTable } from '../components/ui/DataTable.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { downloadCsv, formatInr } from '../components/ui/csvExport.ts';
import type { NavSection } from '../layout/AppShell.tsx';

interface BomProductOption {
  id: string;
  sku: string;
  name: string;
  standardUnitPrice: string;
  unitOfMeasure: string;
}

interface BomMaterialOption {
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
  product: BomProductOption;
  rawMaterial: BomMaterialOption;
}

interface RequirementRow {
  rawMaterialId: string;
  sku: string;
  name: string;
  unitOfMeasure: string;
  requiredQuantity: string;
  onHandQuantity: string;
  shortageQuantity: string;
}

export function BomPage({ onNavigate }: { onNavigate?: (section: NavSection) => void } = {}) {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('production:write');
  const canReadOrders = hasPermission('orders:read');
  const canReadInventory = hasPermission('inventory:read');

  const [items, setItems] = useState<BomItemRow[]>([]);
  const [products, setProducts] = useState<BomProductOption[]>([]);
  const [materials, setMaterials] = useState<BomMaterialOption[]>([]);
  const [requirements, setRequirements] = useState<RequirementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [productId, setProductId] = useState('');
  const [rawMaterialId, setRawMaterialId] = useState('');
  const [quantityPerUnit, setQuantityPerUnit] = useState('');
  const [wastagePercent, setWastagePercent] = useState('5');

  const [calcProductId, setCalcProductId] = useState('');
  const [calcQty, setCalcQty] = useState('25');

  const fetchBomBundle = useCallback(async () => {
    const bomRes = await apiRequest<BomItemRow[]>('/api/v1/bom');
    const prodMap = new Map<string, BomProductOption>();
    const matMap = new Map<string, BomMaterialOption>();
    for (const b of bomRes.data) {
      prodMap.set(b.product.id, b.product);
      matMap.set(b.rawMaterial.id, b.rawMaterial);
    }

    if (canReadOrders) {
      const prodRes = await apiRequest<BomProductOption[]>('/api/v1/products?page=1&pageSize=100');
      for (const p of prodRes.data) prodMap.set(p.id, p);
    }
    if (canReadInventory) {
      const matRes = await apiRequest<BomMaterialOption[]>('/api/v1/inventory/raw-materials');
      for (const m of matRes.data) matMap.set(m.id, m);
    }

    return {
      items: bomRes.data,
      prodList: Array.from(prodMap.values()),
      matList: Array.from(matMap.values()),
    };
  }, [canReadInventory, canReadOrders]);

  const applyBomBundle = useCallback((bundle: Awaited<ReturnType<typeof fetchBomBundle>>) => {
    setItems(bundle.items);
    setProducts(bundle.prodList);
    setMaterials(bundle.matList);
    const firstProd = bundle.prodList[0];
    if (firstProd) {
      setProductId((prev) => prev || firstProd.id);
      setCalcProductId((prev) => prev || firstProd.id);
    }
    const firstMat = bundle.matList[0];
    if (firstMat) {
      setRawMaterialId((prev) => prev || firstMat.id);
    }
  }, []);

  const loadBomData = useCallback(async () => {
    setLoading(true);
    try {
      const bundle = await fetchBomBundle();
      applyBomBundle(bundle);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load BOM items.');
    } finally {
      setLoading(false);
    }
  }, [applyBomBundle, fetchBomBundle]);

  useEffect(() => {
    let cancelled = false;
    async function run(): Promise<void> {
      try {
        const bundle = await fetchBomBundle();
        if (!cancelled) {
          applyBomBundle(bundle);
          setError(null);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof ApiClientError ? err.message : 'Failed to load BOM items.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [applyBomBundle, fetchBomBundle]);

  async function handleCreateBom(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/api/v1/bom', {
        method: 'POST',
        body: JSON.stringify({ productId, rawMaterialId, quantityPerUnit, wastagePercent }),
      });
      setQuantityPerUnit('');
      setSuccess('BOM component saved.');
      await loadBomData();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create BOM item.');
    }
  }

  async function handleCalculate(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiRequest<RequirementRow[]>(
        `/api/v1/bom/requirements?productId=${encodeURIComponent(calcProductId)}&quantity=${encodeURIComponent(calcQty)}`,
      );
      setRequirements(res.data);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to calculate requirements.');
    }
  }

  // Per-product unit cost & gross margin rollup
  const costRollupByProduct = new Map<
    string,
    { product: BomProductOption; materialCost: number; linesCount: number }
  >();
  for (const item of items) {
    const qtyWithWaste = Number(item.quantityPerUnit) * (1 + Number(item.wastagePercent) / 100);
    const lineCost = qtyWithWaste * Number(item.rawMaterial.standardUnitCost);
    const existing = costRollupByProduct.get(item.product.id) ?? {
      product: item.product,
      materialCost: 0,
      linesCount: 0,
    };
    existing.materialCost += lineCost;
    existing.linesCount += 1;
    costRollupByProduct.set(item.product.id, existing);
  }
  const productMargins = Array.from(costRollupByProduct.values()).map((entry) => {
    const sellPrice = Number(entry.product.standardUnitPrice);
    const margin = sellPrice - entry.materialCost;
    const marginPct = sellPrice > 0 ? Math.round((margin / sellPrice) * 100) : 0;
    return { ...entry, sellPrice, margin, marginPct };
  });

  const hasShortage = requirements.some((r) => Number(r.shortageQuantity) > 0);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Bill of Materials & Unit Cost Planning</h1>
          <p>
            Configure product recipes with wastage rules, estimate per-unit gross margins, and check
            real-time stock shortages before launching batches.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={items.length === 0}
            onClick={() => {
              downloadCsv(
                'kottravai-bom.csv',
                ['Product SKU', 'Product', 'Material SKU', 'Raw Material', 'Qty/Unit', 'Wastage %'],
                items.map((i) => [
                  i.product.sku,
                  i.product.name,
                  i.rawMaterial.sku,
                  i.rawMaterial.name,
                  i.quantityPerUnit,
                  i.wastagePercent,
                ]),
              );
            }}
          >
            Export BOM CSV
          </button>
        </div>
      </div>

      <AlertBanner kind="error" message={error} />
      <AlertBanner kind="success" message={success} />

      <div className="grid-two">
        <form
          className="card"
          onSubmit={(e) => {
            void handleCalculate(e);
          }}
        >
          <h3 style={{ marginTop: 0 }}>Material Requirement & Shortage Simulator</h3>
          <div className="form-grid">
            <label className="field">
              Product *
              <select
                required
                value={calcProductId}
                onChange={(e) => {
                  setCalcProductId(e.target.value);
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
              Target Production Units *
              <input
                type="number"
                min="1"
                step="0.001"
                required
                value={calcQty}
                onChange={(e) => {
                  setCalcQty(e.target.value);
                }}
              />
            </label>
          </div>
          <div className="page-actions">
            <button type="submit" className="btn" disabled={!calcProductId}>
              Calculate Shortages
            </button>
            {hasShortage && onNavigate && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  onNavigate('procurement');
                }}
              >
                Go to Procurement & POs →
              </button>
            )}
          </div>

          {requirements.length > 0 && (
            <div style={{ marginTop: '1rem' }}>
              <DataTable
                columns={[
                  { key: 'sku', header: 'SKU', render: (r) => r.sku },
                  { key: 'name', header: 'Material', render: (r) => r.name },
                  {
                    key: 'req',
                    header: 'Required',
                    render: (r) => `${r.requiredQuantity} ${r.unitOfMeasure}`,
                  },
                  {
                    key: 'onhand',
                    header: 'On Hand',
                    render: (r) => `${r.onHandQuantity} ${r.unitOfMeasure}`,
                  },
                  {
                    key: 'short',
                    header: 'Shortage',
                    render: (r) =>
                      Number(r.shortageQuantity) > 0 ? (
                        <StatusBadge status={`SHORTAGE (${r.shortageQuantity})`} />
                      ) : (
                        <StatusBadge status="HEALTHY" />
                      ),
                  },
                ]}
                rows={requirements}
                rowKey={(r) => r.rawMaterialId}
                loading={false}
                error={null}
              />
            </div>
          )}
        </form>

        {canWrite && (
          <form
            className="card"
            onSubmit={(e) => {
              void handleCreateBom(e);
            }}
          >
            <h3 style={{ marginTop: 0 }}>Add BOM Component</h3>
            <div className="form-grid">
              <label className="field">
                Finished Product *
                <select
                  required
                  value={productId}
                  onChange={(e) => {
                    setProductId(e.target.value);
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
                Raw Material *
                <select
                  required
                  value={rawMaterialId}
                  onChange={(e) => {
                    setRawMaterialId(e.target.value);
                  }}
                >
                  <option value="">Select raw material...</option>
                  {materials.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.sku} — {m.name} ({m.unitOfMeasure})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Qty / Unit *
                <input
                  type="number"
                  min="0.0001"
                  step="0.0001"
                  required
                  value={quantityPerUnit}
                  onChange={(e) => {
                    setQuantityPerUnit(e.target.value);
                  }}
                />
              </label>
              <label className="field">
                Wastage %
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={wastagePercent}
                  onChange={(e) => {
                    setWastagePercent(e.target.value);
                  }}
                />
              </label>
            </div>
            <button type="submit" className="btn" disabled={!productId || !rawMaterialId}>
              Save BOM Component
            </button>
          </form>
        )}
      </div>

      {productMargins.length > 0 && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Unit Material Cost & Gross Margin Summary</h2>
          <DataTable
            columns={[
              { key: 'sku', header: 'SKU', render: (r) => <strong>{r.product.sku}</strong> },
              { key: 'name', header: 'Product', render: (r) => r.product.name },
              { key: 'lines', header: 'BOM Inputs', render: (r) => r.linesCount },
              {
                key: 'matcost',
                header: 'Est. Material Cost / Unit',
                render: (r) => formatInr(r.materialCost),
              },
              {
                key: 'sell',
                header: 'Standard Price',
                render: (r) => formatInr(r.sellPrice),
              },
              {
                key: 'margin',
                header: 'Est. Margin (Before Labor)',
                render: (r) => (
                  <strong>
                    {formatInr(r.margin)} ({String(r.marginPct)}%)
                  </strong>
                ),
              },
            ]}
            rows={productMargins}
            rowKey={(r) => r.product.id}
            loading={false}
            error={null}
          />
        </div>
      )}

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Active Bill of Materials</h2>
        <DataTable
          columns={[
            {
              key: 'prod',
              header: 'Product',
              render: (r) => `${r.product.sku} — ${r.product.name}`,
            },
            {
              key: 'mat',
              header: 'Raw Material',
              render: (r) => `${r.rawMaterial.sku} — ${r.rawMaterial.name}`,
            },
            {
              key: 'qty',
              header: 'Qty / Unit',
              render: (r) => `${r.quantityPerUnit} ${r.rawMaterial.unitOfMeasure}`,
            },
            { key: 'waste', header: 'Wastage %', render: (r) => `${r.wastagePercent}%` },
          ]}
          rows={items}
          rowKey={(r) => r.id}
          loading={loading}
          error={null}
        />
      </div>
    </div>
  );
}
