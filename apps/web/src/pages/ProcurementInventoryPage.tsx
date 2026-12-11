import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { downloadCsv, formatInr, suggestDocCode } from '../components/ui/csvExport.ts';
import { DataTable, type Column } from '../components/ui/DataTable.tsx';
import { Drawer } from '../components/ui/Drawer.tsx';
import {
  IconAlertTriangle,
  IconDownload,
  IconPlus,
  IconProcurement,
  IconSearch,
} from '../components/ui/Icons.tsx';
import { KpiCard } from '../components/ui/KpiCard.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';

interface Supplier {
  id: string;
  code: string;
  name: string;
  contactName: string | null;
  phone: string | null;
}

interface RawMaterial {
  id: string;
  sku: string;
  name: string;
  unitOfMeasure: string;
  standardUnitCost: string;
  reorderThreshold: string | null;
}

interface Location {
  id: string;
  code: string;
  name: string;
  clusterId: string | null;
}

interface StockRow {
  itemType: string;
  rawMaterialId: string | null;
  productId: string | null;
  locationId: string;
  onHandQuantity: string;
}

interface ReorderAlert {
  rawMaterialId: string;
  sku: string;
  name: string;
  unitOfMeasure: string;
  onHand: number;
  reorderThreshold: number;
  shortfall: number;
}

interface PoItem {
  id: string;
  rawMaterialId: string;
  orderedQuantity: string;
  receivedQuantity: string;
  unitCost: string;
  rawMaterial: { sku: string; name: string };
}

interface PurchaseOrder {
  id: string;
  poNumber: string;
  status: string;
  orderDate: string;
  expectedDate: string | null;
  totalAmount: string;
  supplier: { code: string; name: string };
  items: PoItem[];
}

interface StockMovement {
  id: string;
  movementType: string;
  itemType: string;
  quantityDelta: string;
  occurredAt: string;
  notes: string | null;
  rawMaterial?: { sku: string; name: string } | null;
  product?: { sku: string; name: string } | null;
  location?: { code: string; name: string } | null;
}

type ProcTab = 'stock' | 'pos' | 'alerts' | 'movements' | 'suppliers';
type ProcDrawer =
  'new-po' | 'grn' | 'movement' | 'transfer' | 'new-supplier' | 'new-material' | null;

export function ProcurementInventoryPage() {
  const { hasPermission } = useAuth();
  const canWriteProc = hasPermission('procurement:write');
  const canWriteInv = hasPermission('inventory:write');

  const [tab, setTab] = useState<ProcTab>('stock');
  const [drawer, setDrawer] = useState<ProcDrawer>(null);

  const [stockRows, setStockRows] = useState<StockRow[]>([]);
  const [alerts, setAlerts] = useState<ReorderAlert[]>([]);
  const [pos, setPos] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [materials, setMaterials] = useState<RawMaterial[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Create PO form
  const [poNumber, setPoNumber] = useState(() => suggestDocCode('PO'));
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poMaterialId, setPoMaterialId] = useState('');
  const [poQty, setPoQty] = useState('50');
  const [poExpectedDate, setPoExpectedDate] = useState('');

  // GRN form
  const [grnPoId, setGrnPoId] = useState('');
  const [grnReceiptNum, setGrnReceiptNum] = useState(() => suggestDocCode('GRN'));
  const [grnLocationId, setGrnLocationId] = useState('');
  const [grnPoItemId, setGrnPoItemId] = useState('');
  const [grnQty, setGrnQty] = useState('25');

  // Stock Movement form
  const [movType, setMovType] = useState<'RECEIPT' | 'ISSUE' | 'ADJUSTMENT'>('ADJUSTMENT');
  const [movMaterialId, setMovMaterialId] = useState('');
  const [movLocationId, setMovLocationId] = useState('');
  const [movQtyDelta, setMovQtyDelta] = useState('10');
  const [movNotes, setMovNotes] = useState('');

  // Transfer form
  const [trMaterialId, setTrMaterialId] = useState('');
  const [trFromLocId, setTrFromLocId] = useState('');
  const [trToLocId, setTrToLocId] = useState('');
  const [trQty, setTrQty] = useState('10');

  // Supplier & Raw Material forms
  const [supCode, setSupCode] = useState(() => suggestDocCode('SUP'));
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');

  const [matSku, setMatSku] = useState(() => suggestDocCode('RM'));
  const [matName, setMatName] = useState('');
  const [matUom, setMatUom] = useState('KG');
  const [matCost, setMatCost] = useState('120');
  const [matThreshold, setMatThreshold] = useState('20');

  const fetchAll = useCallback(async () => {
    const [stRes, alRes, poRes, supRes, matRes, locRes, movRes] = await Promise.all([
      apiRequest<StockRow[]>('/api/v1/inventory/stock'),
      apiRequest<ReorderAlert[]>('/api/v1/inventory/reorder-alerts'),
      apiRequest<PurchaseOrder[]>('/api/v1/purchase-orders?pageSize=100'),
      apiRequest<Supplier[]>('/api/v1/suppliers?pageSize=100'),
      apiRequest<RawMaterial[]>('/api/v1/inventory/raw-materials'),
      apiRequest<Location[]>('/api/v1/org/locations'),
      apiRequest<StockMovement[]>('/api/v1/inventory/movements?pageSize=80'),
    ]);
    return {
      stockRows: stRes.data,
      alerts: alRes.data,
      pos: poRes.data,
      suppliers: supRes.data,
      materials: matRes.data,
      locations: locRes.data,
      movements: movRes.data,
    };
  }, []);

  const applyBundle = useCallback(
    (bundle: {
      stockRows: StockRow[];
      alerts: ReorderAlert[];
      pos: PurchaseOrder[];
      suppliers: Supplier[];
      materials: RawMaterial[];
      locations: Location[];
      movements: StockMovement[];
    }) => {
      setStockRows(bundle.stockRows);
      setAlerts(bundle.alerts);
      setPos(bundle.pos);
      setSuppliers(bundle.suppliers);
      setMaterials(bundle.materials);
      setLocations(bundle.locations);
      setMovements(bundle.movements);

      setPoSupplierId((prev) => prev || bundle.suppliers[0]?.id || '');
      setPoMaterialId((prev) => prev || bundle.materials[0]?.id || '');
      setMovMaterialId((prev) => prev || bundle.materials[0]?.id || '');
      setTrMaterialId((prev) => prev || bundle.materials[0]?.id || '');
      setGrnLocationId((prev) => prev || bundle.locations[0]?.id || '');
      setMovLocationId((prev) => prev || bundle.locations[0]?.id || '');
      setTrFromLocId((prev) => prev || bundle.locations[0]?.id || '');
      setTrToLocId((prev) => prev || bundle.locations[1]?.id || bundle.locations[0]?.id || '');
    },
    [],
  );

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      applyBundle(await fetchAll());
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load procurement & stock.');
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
            err instanceof ApiClientError ? err.message : 'Failed to load procurement & stock.',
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

  function handleDownloadStockCsv(): void {
    downloadCsv(
      'kottravai-warehouse-stock.csv',
      [
        'Material / SKU',
        'SKU',
        'Warehouse Hub',
        'Hub Code',
        'On Hand',
        'Unit',
        'Est Value (INR)',
        'Health',
      ],
      enrichedStock.map((r) => [
        r.itemName,
        r.sku,
        r.locationName,
        r.locationCode,
        r.onHand,
        r.uom,
        (r.onHand * r.unitCost).toFixed(2),
        r.isLow ? 'LOW_STOCK' : 'HEALTHY',
      ]),
    );
  }

  async function handleCreatePo(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          poNumber,
          supplierId: poSupplierId,
          expectedDate: poExpectedDate || undefined,
          items: [{ rawMaterialId: poMaterialId, orderedQuantity: poQty }],
        }),
      });
      setPoNumber(suggestDocCode('PO'));
      setDrawer(null);
      setFeedback('Purchase order created cleanly.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create purchase order.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleIssuePo(id: string): Promise<void> {
    setError(null);
    try {
      await apiRequest(`/api/v1/purchase-orders/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'ISSUED' }),
      });
      setFeedback('Purchase order issued to supplier.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to issue PO.');
    }
  }

  async function handleCreateGrn(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/purchase-orders/goods-receipts', {
        method: 'POST',
        body: JSON.stringify({
          receiptNumber: grnReceiptNum,
          purchaseOrderId: grnPoId,
          locationId: grnLocationId,
          items: [{ purchaseOrderItemId: grnPoItemId, receivedQuantity: grnQty }],
        }),
      });
      setGrnReceiptNum(suggestDocCode('GRN'));
      setDrawer(null);
      setFeedback('Goods Receipt Note (GRN) posted and warehouse stock updated.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to post goods receipt.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordMovement(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/inventory/movements', {
        method: 'POST',
        body: JSON.stringify({
          movementType: movType,
          itemType: 'RAW_MATERIAL',
          rawMaterialId: movMaterialId,
          locationId: movLocationId,
          quantityDelta: movQtyDelta,
          notes: movNotes || undefined,
        }),
      });
      setMovNotes('');
      setDrawer(null);
      setFeedback('Stock adjustment movement posted.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to record movement.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTransfer(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/inventory/transfer', {
        method: 'POST',
        body: JSON.stringify({
          itemType: 'RAW_MATERIAL',
          rawMaterialId: trMaterialId,
          fromLocationId: trFromLocId,
          toLocationId: trToLocId,
          quantity: trQty,
        }),
      });
      setDrawer(null);
      setFeedback('Inter-hub stock transfer completed cleanly.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to transfer stock.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateSupplier(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/suppliers', {
        method: 'POST',
        body: JSON.stringify({
          code: supCode,
          name: supName,
          contactName: supContact || undefined,
          phone: supPhone || undefined,
        }),
      });
      setSupCode(suggestDocCode('SUP'));
      setSupName('');
      setSupContact('');
      setSupPhone('');
      setDrawer(null);
      setFeedback('Supplier registered.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to add supplier.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateMaterial(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/inventory/raw-materials', {
        method: 'POST',
        body: JSON.stringify({
          sku: matSku,
          name: matName,
          unitOfMeasure: matUom,
          standardUnitCost: matCost,
          reorderThreshold: matThreshold || undefined,
        }),
      });
      setMatSku(suggestDocCode('RM'));
      setMatName('');
      setDrawer(null);
      setFeedback('Raw material added cleanly.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to add raw material.');
    } finally {
      setSubmitting(false);
    }
  }

  const materialMap = new Map(materials.map((m) => [m.id, m]));
  const locationMap = new Map(locations.map((l) => [l.id, l]));
  const normalizedSearch = searchTerm.trim().toLowerCase();

  const enrichedStock = stockRows
    .map((row, idx) => {
      const mat = row.rawMaterialId ? materialMap.get(row.rawMaterialId) : undefined;
      const loc = locationMap.get(row.locationId);
      const qty = Number(row.onHandQuantity);
      const threshold = Number(mat?.reorderThreshold ?? 0);
      return {
        key: `${row.locationId}-${row.rawMaterialId ?? row.productId ?? String(idx)}`,
        itemName: mat?.name ?? (row.rawMaterialId ? 'Raw Material' : 'Finished Product'),
        sku: mat?.sku ?? 'SKU',
        uom: mat?.unitOfMeasure ?? 'UNIT',
        locationName: loc?.name ?? row.locationId,
        locationCode: loc?.code ?? '',
        onHand: qty,
        threshold,
        isLow: row.itemType === 'RAW_MATERIAL' && threshold > 0 && qty <= threshold,
        unitCost: Number(mat?.standardUnitCost ?? 0),
        rawMaterialId: row.rawMaterialId,
      };
    })
    .filter(
      (s) =>
        !normalizedSearch ||
        s.itemName.toLowerCase().includes(normalizedSearch) ||
        s.sku.toLowerCase().includes(normalizedSearch) ||
        s.locationName.toLowerCase().includes(normalizedSearch),
    );

  const filteredPos = pos.filter((p) => {
    const matchesStatus = statusFilter === 'ALL' || p.status === statusFilter;
    const matchesQuery =
      !normalizedSearch ||
      p.poNumber.toLowerCase().includes(normalizedSearch) ||
      p.supplier.name.toLowerCase().includes(normalizedSearch);
    return matchesStatus && matchesQuery;
  });

  const openPosCount = pos.filter(
    (p) => p.status !== 'RECEIVED' && p.status !== 'CANCELLED',
  ).length;
  const totalStockValue = enrichedStock.reduce((s, r) => s + r.onHand * r.unitCost, 0);

  const selectedGrnPo = pos.find((p) => p.id === grnPoId);

  const stockColumns: Column<(typeof enrichedStock)[number]>[] = [
    {
      key: 'item',
      header: 'Material / SKU',
      render: (r) => (
        <div>
          <span className="cell-title">{r.itemName}</span>
          <span className="cell-sub mono">{r.sku}</span>
        </div>
      ),
    },
    {
      key: 'loc',
      header: 'Warehouse Hub',
      render: (r) => (
        <div>
          <span className="cell-title">{r.locationName}</span>
          <span className="cell-sub mono">{r.locationCode}</span>
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'On Hand',
      render: (r) => (
        <strong className="mono">
          {r.onHand} {r.uom}
        </strong>
      ),
    },
    {
      key: 'val',
      header: 'Est. Value',
      render: (r) => <span className="mono">{formatInr(r.onHand * r.unitCost)}</span>,
    },
    {
      key: 'health',
      header: 'Stock Health',
      render: (r) =>
        r.isLow ? (
          <span className="badge badge-danger">Low (&le; {r.threshold})</span>
        ) : (
          <StatusBadge status="ACTIVE" />
        ),
    },
  ];

  const poColumns: Column<PurchaseOrder>[] = [
    {
      key: 'po',
      header: 'PO # & Date',
      render: (p) => (
        <div>
          <span className="cell-title mono">{p.poNumber}</span>
          <span className="cell-sub">{new Date(p.orderDate).toLocaleDateString()}</span>
        </div>
      ),
    },
    {
      key: 'sup',
      header: 'Supplier',
      render: (p) => (
        <div>
          <span className="cell-title">{p.supplier.name}</span>
          <span className="cell-sub mono">{p.supplier.code}</span>
        </div>
      ),
    },
    {
      key: 'items',
      header: 'Material Line',
      render: (p) => (
        <div>
          <span className="cell-title">{p.items[0]?.rawMaterial.name ?? 'Items'}</span>
          <span className="cell-sub">
            Ordered: {p.items[0]?.orderedQuantity ?? 0} · Received:{' '}
            {p.items[0]?.receivedQuantity ?? 0}
          </span>
        </div>
      ),
    },
    {
      key: 'val',
      header: 'PO Value',
      render: (p) => <strong className="mono">{formatInr(p.totalAmount)}</strong>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (p) => <StatusBadge status={p.status} />,
    },
    {
      key: 'act',
      header: 'Actions',
      render: (p) => (
        <div className="row-actions">
          {canWriteProc && p.status === 'DRAFT' && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                void handleIssuePo(p.id);
              }}
            >
              Issue PO
            </button>
          )}
          {canWriteProc && (p.status === 'ISSUED' || p.status === 'PARTIALLY_RECEIVED') && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setGrnPoId(p.id);
                const firstItem = p.items[0];
                if (firstItem) {
                  setGrnPoItemId(firstItem.id);
                  const rem = Math.max(
                    1,
                    Number(firstItem.orderedQuantity) - Number(firstItem.receivedQuantity),
                  );
                  setGrnQty(String(rem));
                }
                setDrawer('grn');
              }}
            >
              Receive Goods (GRN)
            </button>
          )}
        </div>
      ),
    },
  ];

  const alertColumns: Column<ReorderAlert>[] = [
    {
      key: 'mat',
      header: 'Raw Material',
      render: (a) => (
        <div>
          <span className="cell-title">{a.name}</span>
          <span className="cell-sub mono">{a.sku}</span>
        </div>
      ),
    },
    {
      key: 'onHand',
      header: 'Current On Hand',
      render: (a) => (
        <span className="mono">
          {a.onHand} {a.unitOfMeasure}
        </span>
      ),
    },
    {
      key: 'thresh',
      header: 'Threshold',
      render: (a) => (
        <span className="mono">
          {a.reorderThreshold} {a.unitOfMeasure}
        </span>
      ),
    },
    {
      key: 'short',
      header: 'Shortfall',
      render: (a) => (
        <span className="badge badge-danger">
          -{a.shortfall} {a.unitOfMeasure}
        </span>
      ),
    },
    {
      key: 'act',
      header: 'Quick Replenish',
      render: (a) =>
        canWriteProc ? (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setPoMaterialId(a.rawMaterialId);
              setPoQty(String(Math.max(25, Math.ceil(a.reorderThreshold * 2))));
              setDrawer('new-po');
            }}
          >
            <IconPlus size={13} /> Order Now
          </button>
        ) : null,
    },
  ];

  const movementColumns: Column<StockMovement>[] = [
    {
      key: 'date',
      header: 'Occurred At',
      render: (m) => new Date(m.occurredAt).toLocaleString(),
    },
    {
      key: 'type',
      header: 'Movement',
      render: (m) => <StatusBadge status={m.movementType} />,
    },
    {
      key: 'item',
      header: 'Material / SKU',
      render: (m) => m.rawMaterial?.name ?? m.product?.name ?? m.itemType,
    },
    {
      key: 'loc',
      header: 'Warehouse',
      render: (m) => m.location?.name ?? 'Hub',
    },
    {
      key: 'delta',
      header: 'Qty Delta',
      render: (m) => <strong className="mono">{m.quantityDelta}</strong>,
    },
  ];

  const supplierColumns: Column<Supplier>[] = [
    { key: 'code', header: 'Code', render: (s) => <strong className="mono">{s.code}</strong> },
    { key: 'name', header: 'Supplier Name', render: (s) => s.name },
    { key: 'contact', header: 'Contact Person', render: (s) => s.contactName ?? '—' },
    { key: 'phone', header: 'Phone', render: (s) => s.phone ?? '—' },
  ];

  return (
    <div>
      <div className="page-head">
        <div>
          <span className="page-eyebrow">
            <IconProcurement size={12} /> Supply Chain &amp; Inventory
          </span>
          <h1>Procurement &amp; Warehouse Stock</h1>
          <p className="page-subtitle">
            Monitor cluster raw material balances, replenish reorder alerts cleanly via POs, and log
            GRN receipts.
          </p>
        </div>

        <div className="page-actions">
          <button type="button" className="btn btn-secondary" onClick={handleDownloadStockCsv}>
            <IconDownload size={15} /> Stock CSV
          </button>
          {canWriteInv && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setDrawer('movement');
                }}
              >
                Adjust Stock
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setDrawer('transfer');
                }}
              >
                Transfer Hub
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setDrawer('new-material');
                }}
              >
                <IconPlus size={15} /> Material
              </button>
            </>
          )}
          {canWriteProc && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setDrawer('new-supplier');
                }}
              >
                <IconPlus size={15} /> Supplier
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setDrawer('new-po');
                }}
              >
                <IconPlus size={15} /> New Purchase Order
              </button>
            </>
          )}
        </div>
      </div>

      <AlertBanner kind="error" message={error} />
      <AlertBanner kind="success" message={feedback} />

      <div className="kpi-grid">
        <KpiCard
          label="Estimated Stock Value"
          tone="brand"
          icon={<IconProcurement size={16} />}
          value={formatInr(totalStockValue)}
          sub={`${String(materials.length)} active raw materials tracked`}
        />
        <KpiCard
          label="Reorder Alerts"
          tone={alerts.length > 0 ? 'warning' : 'success'}
          icon={<IconAlertTriangle size={16} />}
          value={alerts.length}
          sub={alerts.length > 0 ? 'Materials need PO replenishment' : 'All stock healthy'}
        />
        <KpiCard
          label="Open Purchase Orders"
          value={openPosCount}
          sub={`${String(pos.length)} total POs across ${String(suppliers.length)} suppliers`}
        />
        <KpiCard
          label="Stock Ledger Entries"
          value={movements.length}
          sub="Recent verified warehouse movements"
        />
      </div>

      <div className="pill-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'stock'}
          className={`pill-tab ${tab === 'stock' ? 'active' : ''}`}
          onClick={() => {
            setTab('stock');
          }}
        >
          Live Warehouse Stock <span className="pill-count">{stockRows.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'alerts'}
          className={`pill-tab ${tab === 'alerts' ? 'active' : ''}`}
          onClick={() => {
            setTab('alerts');
          }}
        >
          Reorder Alerts <span className="pill-count">{alerts.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'pos'}
          className={`pill-tab ${tab === 'pos' ? 'active' : ''}`}
          onClick={() => {
            setTab('pos');
          }}
        >
          Purchase Orders <span className="pill-count">{pos.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'movements'}
          className={`pill-tab ${tab === 'movements' ? 'active' : ''}`}
          onClick={() => {
            setTab('movements');
          }}
        >
          Movements <span className="pill-count">{movements.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'suppliers'}
          className={`pill-tab ${tab === 'suppliers' ? 'active' : ''}`}
          onClick={() => {
            setTab('suppliers');
          }}
        >
          Suppliers <span className="pill-count">{suppliers.length}</span>
        </button>
      </div>

      <section className="panel">
        <div className="filter-toolbar">
          <div className="filter-toolbar-left">
            <div className="input-icon-wrap">
              <IconSearch size={15} />
              <input
                type="search"
                aria-label="Filter procurement or stock records"
                placeholder="Search SKU, raw material, PO#, or hub..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                }}
              />
            </div>
            {tab === 'pos' && (
              <select
                className="filter-select"
                aria-label="Filter PO status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                }}
              >
                <option value="ALL">All PO Statuses</option>
                <option value="DRAFT">Draft</option>
                <option value="ISSUED">Issued</option>
                <option value="PARTIALLY_RECEIVED">Partially Received</option>
                <option value="RECEIVED">Received</option>
              </select>
            )}
          </div>
          {tab === 'pos' && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                downloadCsv(
                  'kottravai-purchase-orders.csv',
                  ['PO Number', 'Supplier', 'Date', 'Status', 'Total (INR)'],
                  filteredPos.map((p) => [
                    p.poNumber,
                    p.supplier.name,
                    p.orderDate.slice(0, 10),
                    p.status,
                    p.totalAmount,
                  ]),
                );
              }}
            >
              <IconDownload size={14} /> POs CSV
            </button>
          )}
        </div>

        {tab === 'stock' && (
          <DataTable
            columns={stockColumns}
            rows={enrichedStock}
            rowKey={(r) => r.key}
            loading={loading}
            error={null}
            emptyMessage="No warehouse inventory balances recorded yet."
          />
        )}
        {tab === 'alerts' && (
          <DataTable
            columns={alertColumns}
            rows={alerts}
            rowKey={(a) => a.rawMaterialId}
            loading={loading}
            error={null}
            emptyMessage="No raw materials are currently below reorder threshold."
          />
        )}
        {tab === 'pos' && (
          <DataTable
            columns={poColumns}
            rows={filteredPos}
            rowKey={(p) => p.id}
            loading={loading}
            error={null}
            emptyMessage="No purchase orders match your filter."
          />
        )}
        {tab === 'movements' && (
          <DataTable
            columns={movementColumns}
            rows={movements}
            rowKey={(m) => m.id}
            loading={loading}
            error={null}
            emptyMessage="No inventory movements recorded yet."
          />
        )}
        {tab === 'suppliers' && (
          <DataTable
            columns={supplierColumns}
            rows={suppliers}
            rowKey={(s) => s.id}
            loading={loading}
            error={null}
            emptyMessage="No suppliers registered yet."
          />
        )}
      </section>

      {/* Drawer: New Purchase Order */}
      <Drawer
        open={drawer === 'new-po'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Raise Purchase Order"
        subtitle="Order raw craft inputs from an approved supplier."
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
            <button type="submit" form="new-po-form" className="btn" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create Purchase Order'}
            </button>
          </>
        }
      >
        <form
          id="new-po-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleCreatePo(e);
          }}
        >
          <div className="form-grid">
            <div>
              <label htmlFor="po-num">PO Reference</label>
              <input
                id="po-num"
                className="mono"
                required
                value={poNumber}
                onChange={(e) => {
                  setPoNumber(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="po-exp">Expected Delivery</label>
              <input
                id="po-exp"
                type="date"
                value={poExpectedDate}
                onChange={(e) => {
                  setPoExpectedDate(e.target.value);
                }}
              />
            </div>
          </div>
          <div>
            <label htmlFor="po-sup">Supplier</label>
            <select
              id="po-sup"
              required
              value={poSupplierId}
              onChange={(e) => {
                setPoSupplierId(e.target.value);
              }}
            >
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>
          <div className="form-grid">
            <div>
              <label htmlFor="po-mat">Raw Material</label>
              <select
                id="po-mat"
                required
                value={poMaterialId}
                onChange={(e) => {
                  setPoMaterialId(e.target.value);
                }}
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.sku})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="po-qty">Order Quantity</label>
              <input
                id="po-qty"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={poQty}
                onChange={(e) => {
                  setPoQty(e.target.value);
                }}
              />
            </div>
          </div>
        </form>
      </Drawer>

      {/* Drawer: Receive Goods (GRN) */}
      <Drawer
        open={drawer === 'grn'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Record Goods Receipt (GRN)"
        subtitle="Receive supplier shipment directly into a cluster warehouse."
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
            <button type="submit" form="grn-form" className="btn" disabled={submitting}>
              {submitting ? 'Posting...' : 'Post GRN'}
            </button>
          </>
        }
      >
        <form
          id="grn-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleCreateGrn(e);
          }}
        >
          <div>
            <label htmlFor="grn-num">GRN Reference</label>
            <input
              id="grn-num"
              className="mono"
              required
              value={grnReceiptNum}
              onChange={(e) => {
                setGrnReceiptNum(e.target.value);
              }}
            />
          </div>
          <div>
            <label htmlFor="grn-po">Purchase Order</label>
            <select
              id="grn-po"
              required
              value={grnPoId}
              onChange={(e) => {
                setGrnPoId(e.target.value);
                const found = pos.find((p) => p.id === e.target.value);
                if (found?.items[0]) setGrnPoItemId(found.items[0].id);
              }}
            >
              {pos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.poNumber} — {p.supplier.name}
                </option>
              ))}
            </select>
          </div>
          {selectedGrnPo && (
            <div>
              <label htmlFor="grn-item">PO Line Material</label>
              <select
                id="grn-item"
                required
                value={grnPoItemId}
                onChange={(e) => {
                  setGrnPoItemId(e.target.value);
                }}
              >
                {selectedGrnPo.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.rawMaterial.name} (Ordered {item.orderedQuantity}, Recv{' '}
                    {item.receivedQuantity})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="form-grid">
            <div>
              <label htmlFor="grn-loc">Receiving Warehouse</label>
              <select
                id="grn-loc"
                required
                value={grnLocationId}
                onChange={(e) => {
                  setGrnLocationId(e.target.value);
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
              <label htmlFor="grn-qty">Received Quantity</label>
              <input
                id="grn-qty"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={grnQty}
                onChange={(e) => {
                  setGrnQty(e.target.value);
                }}
              />
            </div>
          </div>
        </form>
      </Drawer>

      {/* Drawer: Stock Adjustment */}
      <Drawer
        open={drawer === 'movement'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Post Inventory Movement"
        subtitle="Record manual warehouse adjustment, opening stock receipt, or issue."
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
            <button type="submit" form="mov-form" className="btn" disabled={submitting}>
              {submitting ? 'Recording...' : 'Post Movement'}
            </button>
          </>
        }
      >
        <form
          id="mov-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleRecordMovement(e);
          }}
        >
          <div>
            <label htmlFor="mv-type">Movement Type</label>
            <select
              id="mv-type"
              value={movType}
              onChange={(e) => {
                setMovType(e.target.value as 'RECEIPT' | 'ISSUE' | 'ADJUSTMENT');
              }}
            >
              <option value="RECEIPT">RECEIPT (Positive)</option>
              <option value="ISSUE">ISSUE (Negative)</option>
              <option value="ADJUSTMENT">ADJUSTMENT (+/-)</option>
            </select>
          </div>
          <div>
            <label htmlFor="mv-mat">Raw Material</label>
            <select
              id="mv-mat"
              required
              value={movMaterialId}
              onChange={(e) => {
                setMovMaterialId(e.target.value);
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
              <label htmlFor="mv-loc">Warehouse Location</label>
              <select
                id="mv-loc"
                required
                value={movLocationId}
                onChange={(e) => {
                  setMovLocationId(e.target.value);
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
              <label htmlFor="mv-delta">Quantity Delta</label>
              <input
                id="mv-delta"
                type="number"
                step="0.01"
                required
                value={movQtyDelta}
                onChange={(e) => {
                  setMovQtyDelta(e.target.value);
                }}
              />
            </div>
          </div>
          <div>
            <label htmlFor="mv-notes">Audit Reason</label>
            <input
              id="mv-notes"
              value={movNotes}
              onChange={(e) => {
                setMovNotes(e.target.value);
              }}
              placeholder="Physical cycle count variance or spoilage adjustment"
            />
          </div>
        </form>
      </Drawer>

      {/* Drawer: Inter-hub Transfer */}
      <Drawer
        open={drawer === 'transfer'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Transfer Stock Between Hubs"
        subtitle="Atomic serializable transfer between rural manufacturing warehouses."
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
            <button type="submit" form="tr-form" className="btn" disabled={submitting}>
              {submitting ? 'Transferring...' : 'Execute Transfer'}
            </button>
          </>
        }
      >
        <form
          id="tr-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleTransfer(e);
          }}
        >
          <div>
            <label htmlFor="tr-mat">Raw Material</label>
            <select
              id="tr-mat"
              required
              value={trMaterialId}
              onChange={(e) => {
                setTrMaterialId(e.target.value);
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
              <label htmlFor="tr-from">From Warehouse</label>
              <select
                id="tr-from"
                required
                value={trFromLocId}
                onChange={(e) => {
                  setTrFromLocId(e.target.value);
                }}
              >
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tr-to">To Warehouse</label>
              <select
                id="tr-to"
                required
                value={trToLocId}
                onChange={(e) => {
                  setTrToLocId(e.target.value);
                }}
              >
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="tr-qty">Transfer Quantity</label>
            <input
              id="tr-qty"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={trQty}
              onChange={(e) => {
                setTrQty(e.target.value);
              }}
            />
          </div>
        </form>
      </Drawer>

      {/* Drawer: Add Supplier */}
      <Drawer
        open={drawer === 'new-supplier'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Register Material Supplier"
        subtitle="Onboard rural agricultural fiber, clay, or packaging vendor."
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
            <button type="submit" form="sup-form" className="btn" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Supplier'}
            </button>
          </>
        }
      >
        <form
          id="sup-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleCreateSupplier(e);
          }}
        >
          <div className="form-grid">
            <div>
              <label htmlFor="s-code">Supplier Code</label>
              <input
                id="s-code"
                className="mono"
                required
                value={supCode}
                onChange={(e) => {
                  setSupCode(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="s-name">Vendor Name</label>
              <input
                id="s-name"
                required
                value={supName}
                onChange={(e) => {
                  setSupName(e.target.value);
                }}
              />
            </div>
          </div>
          <div className="form-grid">
            <div>
              <label htmlFor="s-contact">Contact Name</label>
              <input
                id="s-contact"
                value={supContact}
                onChange={(e) => {
                  setSupContact(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="s-phone">Phone</label>
              <input
                id="s-phone"
                value={supPhone}
                onChange={(e) => {
                  setSupPhone(e.target.value);
                }}
              />
            </div>
          </div>
        </form>
      </Drawer>

      {/* Drawer: Add Raw Material */}
      <Drawer
        open={drawer === 'new-material'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Add Raw Craft Material"
        subtitle="Define SKU, unit of measure, cost & reorder threshold."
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
            <button type="submit" form="mat-form" className="btn" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Raw Material'}
            </button>
          </>
        }
      >
        <form
          id="mat-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleCreateMaterial(e);
          }}
        >
          <div className="form-grid">
            <div>
              <label htmlFor="m-sku">SKU</label>
              <input
                id="m-sku"
                className="mono"
                required
                value={matSku}
                onChange={(e) => {
                  setMatSku(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="m-uom">Unit</label>
              <input
                id="m-uom"
                required
                value={matUom}
                onChange={(e) => {
                  setMatUom(e.target.value);
                }}
              />
            </div>
          </div>
          <div>
            <label htmlFor="m-name">Material Name</label>
            <input
              id="m-name"
              required
              value={matName}
              onChange={(e) => {
                setMatName(e.target.value);
              }}
              placeholder="e.g., Seasoned Coconut Half-Shells"
            />
          </div>
          <div className="form-grid">
            <div>
              <label htmlFor="m-cost">Standard Cost (INR)</label>
              <input
                id="m-cost"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={matCost}
                onChange={(e) => {
                  setMatCost(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="m-thresh">Reorder Alert Threshold</label>
              <input
                id="m-thresh"
                type="number"
                step="0.01"
                min="0"
                value={matThreshold}
                onChange={(e) => {
                  setMatThreshold(e.target.value);
                }}
              />
            </div>
          </div>
        </form>
      </Drawer>
    </div>
  );
}
