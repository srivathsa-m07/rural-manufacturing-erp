import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { DataTable } from '../components/ui/DataTable.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { downloadCsv, formatInr, suggestDocCode } from '../components/ui/csvExport.ts';

interface Supplier {
  id: string;
  code: string;
  name: string;
  contactName?: string | null;
  phone?: string | null;
  address?: string | null;
}

interface RawMaterial {
  id: string;
  sku: string;
  name: string;
  unitOfMeasure: string;
  standardUnitCost: string;
  reorderThreshold: string | null;
}

interface ProductItem {
  id: string;
  sku: string;
  name: string;
  unitOfMeasure: string;
}

interface LocationItem {
  id: string;
  code: string;
  name: string;
  cluster?: { code: string; name: string } | null;
}

interface PoLineItem {
  id: string;
  rawMaterialId: string;
  orderedQuantity: string;
  unitCost: string;
  lineTotal: string;
  rawMaterial?: { sku: string; name: string; unitOfMeasure: string };
}

interface PurchaseOrder {
  id: string;
  poNumber: string;
  status: string;
  totalAmount: string;
  expectedDate?: string | null;
  supplier: { id: string; code: string; name: string };
  items?: PoLineItem[];
}

interface StockRow {
  itemType: string;
  rawMaterialId: string | null;
  productId: string | null;
  locationId: string;
  onHandQuantity: string;
}

interface MovementRow {
  id: string;
  movementType: string;
  itemType: string;
  quantityDelta: string;
  occurredAt: string;
  notes: string | null;
  location: { name: string };
  rawMaterial?: { sku: string; name: string } | null;
  product?: { sku: string; name: string } | null;
}

interface ReorderAlertRow {
  rawMaterialId: string;
  sku: string;
  name: string;
  unitOfMeasure: string;
  onHand: number;
  reorderThreshold: number;
  shortfall: number;
}

type ProcTab = 'stock' | 'alerts' | 'movements' | 'pos' | 'suppliers' | 'materials';

export function ProcurementInventoryPage({
  onAskAi,
}: {
  onAskAi?: (prompt: string) => void;
} = {}) {
  const { hasPermission } = useAuth();
  const canWriteProcurement = hasPermission('procurement:write');
  const canWriteInventory = hasPermission('inventory:write');
  const canReadOrders = hasPermission('orders:read');

  const [tab, setTab] = useState<ProcTab>('stock');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [stock, setStock] = useState<StockRow[]>([]);
  const [stockTypeFilter, setStockTypeFilter] = useState('');
  const [reorderAlerts, setReorderAlerts] = useState<ReorderAlertRow[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [pos, setPos] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [rawMaterials, setRawMaterials] = useState<RawMaterial[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [locations, setLocations] = useState<LocationItem[]>([]);

  // Supplier form
  const [supCode, setSupCode] = useState('');
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supAddress, setSupAddress] = useState('');

  // Raw material form
  const [rmSku, setRmSku] = useState('');
  const [rmName, setRmName] = useState('');
  const [rmUom, setRmUom] = useState('KG');
  const [rmCost, setRmCost] = useState('');
  const [rmThreshold, setRmThreshold] = useState('');

  // Create PO form
  const [poNumber, setPoNumber] = useState(() => suggestDocCode('PO'));
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poExpectedDate, setPoExpectedDate] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [poMaterialId, setPoMaterialId] = useState('');
  const [poQty, setPoQty] = useState('50');
  const [poUnitCost, setPoUnitCost] = useState('');

  // Record Goods Receipt form
  const [grnNumber, setGrnNumber] = useState(() => suggestDocCode('GRN'));
  const [grnPoId, setGrnPoId] = useState('');
  const [grnLocationId, setGrnLocationId] = useState('');
  const [grnPoItemId, setGrnPoItemId] = useState('');
  const [grnQty, setGrnQty] = useState('');

  // Stock adjustment form
  const [adjMaterialId, setAdjMaterialId] = useState('');
  const [adjLocationId, setAdjLocationId] = useState('');
  const [adjType, setAdjType] = useState<'RECEIPT' | 'ADJUSTMENT'>('ADJUSTMENT');
  const [adjDelta, setAdjDelta] = useState('');
  const [adjNotes, setAdjNotes] = useState('');

  const applyLookups = useCallback(
    (
      mats: RawMaterial[],
      locs: LocationItem[],
      sups: Supplier[],
      poList: PurchaseOrder[],
      prods?: ProductItem[],
    ) => {
      setRawMaterials(mats);
      setLocations(locs);
      setSuppliers(sups);
      setPos(poList);
      if (prods) setProducts(prods);

      const firstSup = sups[0];
      if (firstSup) setPoSupplierId((prev) => prev || firstSup.id);
      const firstMat = mats[0];
      if (firstMat) {
        setPoMaterialId((prev) => prev || firstMat.id);
        setPoUnitCost((prev) => prev || firstMat.standardUnitCost);
        setAdjMaterialId((prev) => prev || firstMat.id);
      }
      const firstLoc = locs[0];
      if (firstLoc) {
        setGrnLocationId((prev) => prev || firstLoc.id);
        setAdjLocationId((prev) => prev || firstLoc.id);
      }
    },
    [],
  );

  const loadLookups = useCallback(async () => {
    try {
      const [matsRes, locsRes, supsRes, posRes] = await Promise.all([
        apiRequest<RawMaterial[]>('/api/v1/inventory/raw-materials'),
        apiRequest<LocationItem[]>('/api/v1/org/locations'),
        apiRequest<Supplier[]>('/api/v1/suppliers?page=1&pageSize=100'),
        apiRequest<PurchaseOrder[]>('/api/v1/purchase-orders?page=1&pageSize=50'),
      ]);
      const prodRes = canReadOrders
        ? await apiRequest<ProductItem[]>('/api/v1/products?page=1&pageSize=100')
        : null;
      applyLookups(matsRes.data, locsRes.data, supsRes.data, posRes.data, prodRes?.data);
    } catch {
      // ignore lookup warning; active tab reports errors
    }
  }, [applyLookups, canReadOrders]);

  const loadTab = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'stock') {
        const res = await apiRequest<StockRow[]>('/api/v1/inventory/stock');
        setStock(res.data);
      } else if (tab === 'alerts') {
        const res = await apiRequest<ReorderAlertRow[]>('/api/v1/inventory/reorder-alerts');
        setReorderAlerts(res.data);
      } else if (tab === 'movements') {
        const res = await apiRequest<MovementRow[]>(
          '/api/v1/inventory/movements?page=1&pageSize=50',
        );
        setMovements(res.data);
      } else if (tab === 'pos') {
        const res = await apiRequest<PurchaseOrder[]>('/api/v1/purchase-orders?page=1&pageSize=50');
        setPos(res.data);
      } else if (tab === 'suppliers') {
        const res = await apiRequest<Supplier[]>('/api/v1/suppliers?page=1&pageSize=50');
        setSuppliers(res.data);
      } else {
        const res = await apiRequest<RawMaterial[]>('/api/v1/inventory/raw-materials');
        setRawMaterials(res.data);
      }
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load procurement data.');
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    let cancelled = false;
    async function runLookups(): Promise<void> {
      try {
        const [matsRes, locsRes, supsRes, posRes] = await Promise.all([
          apiRequest<RawMaterial[]>('/api/v1/inventory/raw-materials'),
          apiRequest<LocationItem[]>('/api/v1/org/locations'),
          apiRequest<Supplier[]>('/api/v1/suppliers?page=1&pageSize=100'),
          apiRequest<PurchaseOrder[]>('/api/v1/purchase-orders?page=1&pageSize=50'),
        ]);
        const prodRes = canReadOrders
          ? await apiRequest<ProductItem[]>('/api/v1/products?page=1&pageSize=100')
          : null;
        if (!cancelled) {
          applyLookups(matsRes.data, locsRes.data, supsRes.data, posRes.data, prodRes?.data);
        }
      } catch {
        // ignore lookup warning
      }
    }
    void runLookups();
    return () => {
      cancelled = true;
    };
  }, [applyLookups, canReadOrders]);

  useEffect(() => {
    let cancelled = false;
    async function runTab(): Promise<void> {
      try {
        if (tab === 'stock') {
          const res = await apiRequest<StockRow[]>('/api/v1/inventory/stock');
          if (!cancelled) setStock(res.data);
        } else if (tab === 'alerts') {
          const res = await apiRequest<ReorderAlertRow[]>('/api/v1/inventory/reorder-alerts');
          if (!cancelled) setReorderAlerts(res.data);
        } else if (tab === 'movements') {
          const res = await apiRequest<MovementRow[]>(
            '/api/v1/inventory/movements?page=1&pageSize=50',
          );
          if (!cancelled) setMovements(res.data);
        } else if (tab === 'pos') {
          const res = await apiRequest<PurchaseOrder[]>(
            '/api/v1/purchase-orders?page=1&pageSize=50',
          );
          if (!cancelled) setPos(res.data);
        } else if (tab === 'suppliers') {
          const res = await apiRequest<Supplier[]>('/api/v1/suppliers?page=1&pageSize=50');
          if (!cancelled) setSuppliers(res.data);
        } else {
          const res = await apiRequest<RawMaterial[]>('/api/v1/inventory/raw-materials');
          if (!cancelled) setRawMaterials(res.data);
        }
        if (!cancelled) setError(null);
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof ApiClientError ? err.message : 'Failed to load procurement data.',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void runTab();
    return () => {
      cancelled = true;
    };
  }, [tab]);

  const materialMap = new Map(rawMaterials.map((m) => [m.id, m]));
  const productMap = new Map(products.map((p) => [p.id, p]));
  const locationMap = new Map(locations.map((l) => [l.id, l]));

  const receivablePos = pos.filter(
    (p) => p.status === 'ISSUED' || p.status === 'PARTIALLY_RECEIVED',
  );
  const selectedGrnPo = receivablePos.find((p) => p.id === grnPoId);

  function handleSelectGrnPo(poId: string): void {
    setGrnPoId(poId);
    const po = receivablePos.find((p) => p.id === poId);
    const firstItem = po?.items?.[0];
    setGrnPoItemId(firstItem?.id ?? '');
    setGrnQty(firstItem?.orderedQuantity ?? '');
  }

  function handleDraftPoFromAlert(alert: ReorderAlertRow): void {
    const mat = materialMap.get(alert.rawMaterialId);
    setPoMaterialId(alert.rawMaterialId);
    setPoQty(String(Math.max(alert.shortfall, alert.reorderThreshold)));
    setPoUnitCost(mat?.standardUnitCost ?? '');
    setPoNumber(suggestDocCode('PO'));
    setPoNotes(
      `Replenishment for ${alert.sku} (shortfall ${String(alert.shortfall)} ${alert.unitOfMeasure})`,
    );
    setTab('pos');
    setSuccess(`Pre-filled replenishment PO form for ${alert.sku}.`);
  }

  async function handleCreatePurchaseOrder(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/api/v1/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          poNumber: poNumber.trim(),
          supplierId: poSupplierId,
          ...(poExpectedDate ? { expectedDate: poExpectedDate } : {}),
          ...(poNotes.trim() ? { notes: poNotes.trim() } : {}),
          items: [
            {
              rawMaterialId: poMaterialId,
              orderedQuantity: poQty,
              ...(poUnitCost.trim() ? { unitCost: poUnitCost.trim() } : {}),
            },
          ],
        }),
      });
      setPoNumber(suggestDocCode('PO'));
      setPoNotes('');
      setSuccess('Purchase order created in DRAFT status.');
      await Promise.all([loadTab(), loadLookups()]);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create purchase order.');
    }
  }

  async function handleRecordGoodsReceipt(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/api/v1/purchase-orders/goods-receipts', {
        method: 'POST',
        body: JSON.stringify({
          receiptNumber: grnNumber.trim(),
          purchaseOrderId: grnPoId,
          locationId: grnLocationId,
          items: [{ purchaseOrderItemId: grnPoItemId, receivedQuantity: grnQty }],
        }),
      });
      setGrnNumber(suggestDocCode('GRN'));
      setGrnQty('');
      setSuccess('Goods receipt recorded and inventory ledger updated.');
      await Promise.all([loadTab(), loadLookups()]);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to record goods receipt.');
    }
  }

  async function handleIssuePo(id: string): Promise<void> {
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/api/v1/purchase-orders/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'ISSUED' }),
      });
      setSuccess('Purchase order issued to supplier.');
      await Promise.all([loadTab(), loadLookups()]);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to issue purchase order.');
    }
  }

  async function handleCreateSupplier(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/api/v1/suppliers', {
        method: 'POST',
        body: JSON.stringify({
          code: supCode.trim(),
          name: supName.trim(),
          ...(supContact.trim() ? { contactName: supContact.trim() } : {}),
          ...(supPhone.trim() ? { phone: supPhone.trim() } : {}),
          ...(supAddress.trim() ? { address: supAddress.trim() } : {}),
        }),
      });
      setSupCode('');
      setSupName('');
      setSupContact('');
      setSupPhone('');
      setSupAddress('');
      setSuccess('Supplier created.');
      await Promise.all([loadTab(), loadLookups()]);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create supplier.');
    }
  }

  async function handleCreateMaterial(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/api/v1/inventory/raw-materials', {
        method: 'POST',
        body: JSON.stringify({
          sku: rmSku.trim(),
          name: rmName.trim(),
          unitOfMeasure: rmUom.trim(),
          standardUnitCost: rmCost.trim(),
          ...(rmThreshold.trim() ? { reorderThreshold: rmThreshold.trim() } : {}),
        }),
      });
      setRmSku('');
      setRmName('');
      setRmCost('');
      setRmThreshold('');
      setSuccess('Raw material created.');
      await Promise.all([loadTab(), loadLookups()]);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create raw material.');
    }
  }

  async function handleStockAdjustment(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/api/v1/inventory/movements', {
        method: 'POST',
        body: JSON.stringify({
          movementType: adjType,
          itemType: 'RAW_MATERIAL',
          rawMaterialId: adjMaterialId,
          locationId: adjLocationId,
          quantityDelta: adjDelta.trim(),
          ...(adjNotes.trim() ? { notes: adjNotes.trim() } : {}),
        }),
      });
      setAdjDelta('');
      setAdjNotes('');
      setSuccess('Stock movement posted to ledger.');
      await loadTab();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to record stock movement.');
    }
  }

  const enrichedStock = stock
    .filter((row) => !stockTypeFilter || row.itemType === stockTypeFilter)
    .map((row) => {
      const mat = row.rawMaterialId ? materialMap.get(row.rawMaterialId) : undefined;
      const prod = row.productId ? productMap.get(row.productId) : undefined;
      const loc = locationMap.get(row.locationId);
      const qty = Number(row.onHandQuantity);
      const threshold = Number(mat?.reorderThreshold ?? 0);
      const isLow = Boolean(mat && threshold > 0 && qty <= threshold);
      return {
        ...row,
        sku: mat?.sku ?? prod?.sku ?? '-',
        itemName: mat?.name ?? prod?.name ?? row.rawMaterialId ?? row.productId ?? '-',
        unit: mat?.unitOfMeasure ?? prod?.unitOfMeasure ?? '',
        locationName: loc ? `${loc.code} — ${loc.name}` : row.locationId,
        health: isLow ? 'LOW STOCK' : 'HEALTHY',
      };
    });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Procurement, Suppliers & Inventory Ledger</h1>
          <p>
            Track multi-location raw materials & finished goods, resolve reorder shortages, and
            process supplier POs and GRNs.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={enrichedStock.length === 0}
            onClick={() => {
              downloadCsv(
                'kottravai-stock-balance.csv',
                ['Item Type', 'SKU', 'Item Name', 'Location', 'On-Hand', 'Unit', 'Health'],
                enrichedStock.map((s) => [
                  s.itemType,
                  s.sku,
                  s.itemName,
                  s.locationName,
                  s.onHandQuantity,
                  s.unit,
                  s.health,
                ]),
              );
            }}
          >
            Export Stock CSV
          </button>
          {onAskAi && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                onAskAi('Which raw materials are below reorder level and which POs are open?');
              }}
            >
              Ask AI: Stock & POs
            </button>
          )}
        </div>
      </div>

      <div className="tabs">
        <button
          type="button"
          className={tab === 'stock' ? 'active' : ''}
          onClick={() => {
            setTab('stock');
          }}
        >
          Stock Overview
        </button>
        <button
          type="button"
          className={tab === 'alerts' ? 'active' : ''}
          onClick={() => {
            setTab('alerts');
          }}
        >
          Reorder Alerts
        </button>
        <button
          type="button"
          className={tab === 'movements' ? 'active' : ''}
          onClick={() => {
            setTab('movements');
          }}
        >
          Movement Ledger
        </button>
        <button
          type="button"
          className={tab === 'pos' ? 'active' : ''}
          onClick={() => {
            setTab('pos');
          }}
        >
          Purchase Orders ({pos.length})
        </button>
        <button
          type="button"
          className={tab === 'materials' ? 'active' : ''}
          onClick={() => {
            setTab('materials');
          }}
        >
          Raw Materials ({rawMaterials.length})
        </button>
        <button
          type="button"
          className={tab === 'suppliers' ? 'active' : ''}
          onClick={() => {
            setTab('suppliers');
          }}
        >
          Suppliers ({suppliers.length})
        </button>
      </div>

      <AlertBanner kind="error" message={error} />
      <AlertBanner kind="success" message={success} />

      {tab === 'stock' && canWriteInventory && (
        <form
          className="card"
          onSubmit={(e) => {
            void handleStockAdjustment(e);
          }}
        >
          <h3 style={{ marginTop: 0 }}>Post Raw Material Receipt / Opening Adjustment</h3>
          <div className="form-grid">
            <label className="field">
              Raw Material *
              <select
                required
                value={adjMaterialId}
                onChange={(e) => {
                  setAdjMaterialId(e.target.value);
                }}
              >
                <option value="">Select raw material...</option>
                {rawMaterials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.sku} — {m.name} ({m.unitOfMeasure})
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Warehouse / Cluster Location *
              <select
                required
                value={adjLocationId}
                onChange={(e) => {
                  setAdjLocationId(e.target.value);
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
              Movement Type *
              <select
                value={adjType}
                onChange={(e) => {
                  setAdjType(e.target.value as 'RECEIPT' | 'ADJUSTMENT');
                }}
              >
                <option value="ADJUSTMENT">ADJUSTMENT (+ or -)</option>
                <option value="RECEIPT">RECEIPT (+)</option>
              </select>
            </label>
            <label className="field">
              Quantity Delta *
              <input
                type="number"
                step="0.001"
                required
                placeholder="e.g. 25 or -5"
                value={adjDelta}
                onChange={(e) => {
                  setAdjDelta(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Notes
              <input
                placeholder="Cycle count or adjustment reason"
                value={adjNotes}
                onChange={(e) => {
                  setAdjNotes(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn" disabled={!adjMaterialId || !adjLocationId}>
            Post Movement
          </button>
        </form>
      )}

      {tab === 'pos' && canWriteProcurement && (
        <div className="grid-two">
          <form
            className="card"
            onSubmit={(e) => {
              void handleCreatePurchaseOrder(e);
            }}
          >
            <h3 style={{ marginTop: 0 }}>New Purchase Order</h3>
            <div className="form-grid">
              <label className="field">
                PO Number *
                <input
                  required
                  value={poNumber}
                  onChange={(e) => {
                    setPoNumber(e.target.value);
                  }}
                />
              </label>
              <label className="field">
                Supplier *
                <select
                  required
                  value={poSupplierId}
                  onChange={(e) => {
                    setPoSupplierId(e.target.value);
                  }}
                >
                  <option value="">Select supplier...</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Raw Material *
                <select
                  required
                  value={poMaterialId}
                  onChange={(e) => {
                    const mat = materialMap.get(e.target.value);
                    setPoMaterialId(e.target.value);
                    if (mat) setPoUnitCost(mat.standardUnitCost);
                  }}
                >
                  <option value="">Select material...</option>
                  {rawMaterials.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.sku} — {m.name} ({m.unitOfMeasure})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Ordered Qty *
                <input
                  type="number"
                  min="0.001"
                  step="0.001"
                  required
                  value={poQty}
                  onChange={(e) => {
                    setPoQty(e.target.value);
                  }}
                />
              </label>
              <label className="field">
                Unit Cost (INR)
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={poUnitCost}
                  onChange={(e) => {
                    setPoUnitCost(e.target.value);
                  }}
                />
              </label>
              <label className="field">
                Expected Delivery Date
                <input
                  type="date"
                  value={poExpectedDate}
                  onChange={(e) => {
                    setPoExpectedDate(e.target.value);
                  }}
                />
              </label>
              <label className="field">
                Notes
                <input
                  value={poNotes}
                  onChange={(e) => {
                    setPoNotes(e.target.value);
                  }}
                />
              </label>
            </div>
            <button type="submit" className="btn" disabled={!poSupplierId || !poMaterialId}>
              Create Purchase Order
            </button>
          </form>

          <form
            className="card"
            onSubmit={(e) => {
              void handleRecordGoodsReceipt(e);
            }}
          >
            <h3 style={{ marginTop: 0 }}>Record Goods Receipt (GRN)</h3>
            <div className="form-grid">
              <label className="field">
                Receipt # *
                <input
                  required
                  value={grnNumber}
                  onChange={(e) => {
                    setGrnNumber(e.target.value);
                  }}
                />
              </label>
              <label className="field">
                Issued Purchase Order *
                <select
                  required
                  value={grnPoId}
                  onChange={(e) => {
                    handleSelectGrnPo(e.target.value);
                  }}
                >
                  <option value="">Select open PO...</option>
                  {receivablePos.map((po) => (
                    <option key={po.id} value={po.id}>
                      {po.poNumber} — {po.supplier.name} ({po.status})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                PO Line Item *
                <select
                  required
                  value={grnPoItemId}
                  onChange={(e) => {
                    setGrnPoItemId(e.target.value);
                    const li = selectedGrnPo?.items?.find((i) => i.id === e.target.value);
                    if (li) setGrnQty(li.orderedQuantity);
                  }}
                  disabled={!selectedGrnPo}
                >
                  <option value="">Select PO item...</option>
                  {(selectedGrnPo?.items ?? []).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.rawMaterial?.sku ?? ''} {item.rawMaterial?.name ?? item.rawMaterialId}{' '}
                      (Ordered: {item.orderedQuantity})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Receiving Location *
                <select
                  required
                  value={grnLocationId}
                  onChange={(e) => {
                    setGrnLocationId(e.target.value);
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
                Received Qty *
                <input
                  type="number"
                  min="0.001"
                  step="0.001"
                  required
                  value={grnQty}
                  onChange={(e) => {
                    setGrnQty(e.target.value);
                  }}
                />
              </label>
            </div>
            <button
              type="submit"
              className="btn"
              disabled={!grnPoId || !grnPoItemId || !grnLocationId}
            >
              Record Goods Receipt
            </button>
          </form>
        </div>
      )}

      {tab === 'materials' && canWriteInventory && (
        <form
          className="card"
          onSubmit={(e) => {
            void handleCreateMaterial(e);
          }}
        >
          <h3 style={{ marginTop: 0 }}>New Raw Material</h3>
          <div className="form-grid">
            <label className="field">
              SKU *
              <input
                required
                placeholder="RM-SILK-01"
                value={rmSku}
                onChange={(e) => {
                  setRmSku(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Material Name *
              <input
                required
                value={rmName}
                onChange={(e) => {
                  setRmName(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Unit *
              <input
                required
                value={rmUom}
                onChange={(e) => {
                  setRmUom(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Standard Unit Cost (INR) *
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={rmCost}
                onChange={(e) => {
                  setRmCost(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Reorder Threshold
              <input
                type="number"
                min="0"
                step="0.001"
                value={rmThreshold}
                onChange={(e) => {
                  setRmThreshold(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn">
            Save Raw Material
          </button>
        </form>
      )}

      {tab === 'suppliers' && canWriteProcurement && (
        <form
          className="card"
          onSubmit={(e) => {
            void handleCreateSupplier(e);
          }}
        >
          <h3 style={{ marginTop: 0 }}>New Supplier</h3>
          <div className="form-grid">
            <label className="field">
              Code *
              <input
                required
                value={supCode}
                onChange={(e) => {
                  setSupCode(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Supplier Name *
              <input
                required
                value={supName}
                onChange={(e) => {
                  setSupName(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Contact Person
              <input
                value={supContact}
                onChange={(e) => {
                  setSupContact(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Phone
              <input
                value={supPhone}
                onChange={(e) => {
                  setSupPhone(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Address
              <input
                value={supAddress}
                onChange={(e) => {
                  setSupAddress(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn">
            Create Supplier
          </button>
        </form>
      )}

      <div className="card">
        {tab === 'stock' && (
          <>
            <div className="card-header-row">
              <h2>Derived Stock Overview</h2>
              <label className="field" style={{ minWidth: '180px' }}>
                Filter Item Type
                <select
                  value={stockTypeFilter}
                  onChange={(e) => {
                    setStockTypeFilter(e.target.value);
                  }}
                >
                  <option value="">All Item Types</option>
                  <option value="RAW_MATERIAL">RAW_MATERIAL</option>
                  <option value="FINISHED_PRODUCT">FINISHED_PRODUCT</option>
                </select>
              </label>
            </div>
            <DataTable
              columns={[
                { key: 'type', header: 'Type', render: (r) => <StatusBadge status={r.itemType} /> },
                { key: 'sku', header: 'SKU', render: (r) => <strong>{r.sku}</strong> },
                { key: 'name', header: 'Item Name', render: (r) => r.itemName },
                { key: 'loc', header: 'Location', render: (r) => r.locationName },
                {
                  key: 'qty',
                  header: 'On-Hand',
                  render: (r) => (
                    <strong>
                      {r.onHandQuantity} {r.unit}
                    </strong>
                  ),
                },
                {
                  key: 'health',
                  header: 'Health',
                  render: (r) => <StatusBadge status={r.health} />,
                },
              ]}
              rows={enrichedStock}
              rowKey={(r) => `${r.locationId}-${r.rawMaterialId ?? r.productId ?? ''}`}
              loading={loading}
              error={null}
            />
          </>
        )}

        {tab === 'alerts' && (
          <DataTable
            columns={[
              { key: 'sku', header: 'SKU', render: (r) => <strong>{r.sku}</strong> },
              { key: 'name', header: 'Raw Material', render: (r) => r.name },
              {
                key: 'onHand',
                header: 'On Hand',
                render: (r) => `${String(r.onHand)} ${r.unitOfMeasure}`,
              },
              {
                key: 'threshold',
                header: 'Threshold',
                render: (r) => `${String(r.reorderThreshold)} ${r.unitOfMeasure}`,
              },
              {
                key: 'shortfall',
                header: 'Shortfall',
                render: (r) => (
                  <strong style={{ color: 'var(--danger)' }}>
                    {String(r.shortfall)} {r.unitOfMeasure}
                  </strong>
                ),
              },
              ...(canWriteProcurement
                ? [
                    {
                      key: 'action',
                      header: 'Action',
                      render: (r: ReorderAlertRow) => (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            handleDraftPoFromAlert(r);
                          }}
                        >
                          Draft Replenishment PO
                        </button>
                      ),
                    },
                  ]
                : []),
            ]}
            rows={reorderAlerts}
            rowKey={(r) => r.rawMaterialId}
            loading={loading}
            error={null}
            emptyMessage="No raw materials are currently below their reorder threshold."
          />
        )}

        {tab === 'movements' && (
          <DataTable
            columns={[
              { key: 'date', header: 'Date', render: (r) => r.occurredAt.slice(0, 10) },
              {
                key: 'type',
                header: 'Movement',
                render: (r) => <StatusBadge status={r.movementType} />,
              },
              {
                key: 'item',
                header: 'Item',
                render: (r) =>
                  r.rawMaterial
                    ? `${r.rawMaterial.sku} — ${r.rawMaterial.name}`
                    : r.product
                      ? `${r.product.sku} — ${r.product.name}`
                      : r.itemType,
              },
              { key: 'loc', header: 'Location', render: (r) => r.location.name },
              { key: 'delta', header: 'Delta', render: (r) => <strong>{r.quantityDelta}</strong> },
              { key: 'notes', header: 'Notes', render: (r) => r.notes ?? '-' },
            ]}
            rows={movements}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
          />
        )}

        {tab === 'pos' && (
          <DataTable
            columns={[
              { key: 'po', header: 'PO #', render: (r) => <strong>{r.poNumber}</strong> },
              { key: 'sup', header: 'Supplier', render: (r) => r.supplier.name },
              {
                key: 'exp',
                header: 'Expected Date',
                render: (r) => (r.expectedDate ? r.expectedDate.slice(0, 10) : '-'),
              },
              { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
              { key: 'total', header: 'Total', render: (r) => formatInr(r.totalAmount) },
              ...(canWriteProcurement
                ? [
                    {
                      key: 'actions',
                      header: 'Actions',
                      render: (r: PurchaseOrder) =>
                        r.status === 'DRAFT' ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              void handleIssuePo(r.id);
                            }}
                          >
                            Issue PO
                          </button>
                        ) : (
                          '-'
                        ),
                    },
                  ]
                : []),
            ]}
            rows={pos}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
          />
        )}

        {tab === 'materials' && (
          <DataTable
            columns={[
              { key: 'sku', header: 'SKU', render: (r) => <strong>{r.sku}</strong> },
              { key: 'name', header: 'Raw Material', render: (r) => r.name },
              { key: 'uom', header: 'Unit', render: (r) => r.unitOfMeasure },
              {
                key: 'cost',
                header: 'Std Unit Cost',
                render: (r) => formatInr(r.standardUnitCost),
              },
              {
                key: 'thresh',
                header: 'Reorder Threshold',
                render: (r) => r.reorderThreshold ?? 'Not set',
              },
            ]}
            rows={rawMaterials}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
          />
        )}

        {tab === 'suppliers' && (
          <DataTable
            columns={[
              { key: 'code', header: 'Code', render: (r) => <strong>{r.code}</strong> },
              { key: 'name', header: 'Supplier Name', render: (r) => r.name },
              { key: 'contact', header: 'Contact', render: (r) => r.contactName ?? '-' },
              { key: 'phone', header: 'Phone', render: (r) => r.phone ?? '-' },
              { key: 'addr', header: 'Address', render: (r) => r.address ?? '-' },
            ]}
            rows={suppliers}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
          />
        )}
      </div>
    </div>
  );
}
