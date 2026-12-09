import { useEffect, useState, type SyntheticEvent } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { DataTable } from '../components/ui/DataTable.tsx';

interface BomItemRow {
  id: string;
  quantityPerUnit: string;
  wastagePercent: string;
  product: { sku: string; name: string };
  rawMaterial: { sku: string; name: string; unitOfMeasure: string };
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

export function BomPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('production:write');
  const [items, setItems] = useState<BomItemRow[]>([]);
  const [requirements, setRequirements] = useState<RequirementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [productId, setProductId] = useState('');
  const [rawMaterialId, setRawMaterialId] = useState('');
  const [quantityPerUnit, setQuantityPerUnit] = useState('');
  const [wastagePercent, setWastagePercent] = useState('0');

  const [calcProductId, setCalcProductId] = useState('');
  const [calcQty, setCalcQty] = useState('10');

  useEffect(() => {
    let cancelled = false;
    async function run(): Promise<void> {
      try {
        const res = await apiRequest<BomItemRow[]>('/api/v1/bom');
        if (!cancelled) {
          setItems(res.data);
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
  }, []);

  async function handleCreateBom(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<BomItemRow>('/api/v1/bom', {
        method: 'POST',
        body: JSON.stringify({ productId, rawMaterialId, quantityPerUnit, wastagePercent }),
      });
      setItems((prev) => [res.data, ...prev]);
      setQuantityPerUnit('');
      setSuccess('BOM item added.');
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

  return (
    <div>
      <AlertBanner kind="error" message={error} />
      <AlertBanner kind="success" message={success} />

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
              Product ID *
              <input
                required
                value={productId}
                onChange={(e) => {
                  setProductId(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Raw Material ID *
              <input
                required
                value={rawMaterialId}
                onChange={(e) => {
                  setRawMaterialId(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Qty / Unit *
              <input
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
                value={wastagePercent}
                onChange={(e) => {
                  setWastagePercent(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn">
            Save BOM Item
          </button>
        </form>
      )}

      <form
        className="card"
        onSubmit={(e) => {
          void handleCalculate(e);
        }}
      >
        <h3 style={{ marginTop: 0 }}>Material Requirement & Shortage Calculator</h3>
        <div className="form-grid">
          <label className="field">
            Product ID *
            <input
              required
              value={calcProductId}
              onChange={(e) => {
                setCalcProductId(e.target.value);
              }}
            />
          </label>
          <label className="field">
            Target Units *
            <input
              required
              value={calcQty}
              onChange={(e) => {
                setCalcQty(e.target.value);
              }}
            />
          </label>
        </div>
        <button type="submit" className="btn">
          Calculate Requirements
        </button>
        {requirements.length > 0 && (
          <div style={{ marginTop: '1rem' }}>
            <DataTable
              columns={[
                { key: 'sku', header: 'Material SKU', render: (r) => r.sku },
                { key: 'name', header: 'Material', render: (r) => r.name },
                { key: 'req', header: 'Required', render: (r) => r.requiredQuantity },
                { key: 'onhand', header: 'On Hand', render: (r) => r.onHandQuantity },
                { key: 'short', header: 'Shortage', render: (r) => r.shortageQuantity },
              ]}
              rows={requirements}
              rowKey={(r) => r.rawMaterialId}
              loading={false}
              error={null}
            />
          </div>
        )}
      </form>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Bill of Materials</h2>
        <DataTable
          columns={[
            { key: 'prod', header: 'Product', render: (r) => r.product.name },
            { key: 'mat', header: 'Raw Material', render: (r) => r.rawMaterial.name },
            { key: 'qty', header: 'Qty / Unit', render: (r) => r.quantityPerUnit },
            { key: 'waste', header: 'Wastage %', render: (r) => r.wastagePercent },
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
