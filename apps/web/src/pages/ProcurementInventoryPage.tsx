import { useEffect, useState, type SyntheticEvent } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { DataTable } from '../components/ui/DataTable.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';

interface Supplier {
  id: string;
  code: string;
  name: string;
}

interface PurchaseOrder {
  id: string;
  poNumber: string;
  status: string;
  totalAmount: string;
  supplier: { name: string };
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
  location: { name: string };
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

export function ProcurementInventoryPage() {
  const { hasPermission } = useAuth();
  const canWriteProcurement = hasPermission('procurement:write');
  const [tab, setTab] = useState<'stock' | 'alerts' | 'movements' | 'pos' | 'suppliers'>('stock');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [stock, setStock] = useState<StockRow[]>([]);
  const [reorderAlerts, setReorderAlerts] = useState<ReorderAlertRow[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [pos, setPos] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);

  const [supCode, setSupCode] = useState('');
  const [supName, setSupName] = useState('');

  const [grnNumber, setGrnNumber] = useState('');
  const [grnPoId, setGrnPoId] = useState('');
  const [grnLocationId, setGrnLocationId] = useState('');
  const [grnPoItemId, setGrnPoItemId] = useState('');
  const [grnQty, setGrnQty] = useState('');

  async function handleRecordGoodsReceipt(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/api/v1/purchase-orders/goods-receipts', {
        method: 'POST',
        body: JSON.stringify({
          receiptNumber: grnNumber,
          purchaseOrderId: grnPoId,
          locationId: grnLocationId,
          items: [{ purchaseOrderItemId: grnPoItemId, receivedQuantity: grnQty }],
        }),
      });
      setGrnNumber('');
      setGrnQty('');
      setSuccess('Goods receipt recorded and inventory ledger updated.');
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
      setPos((prev) => prev.map((p) => (p.id === id ? { ...p, status: 'ISSUED' } : p)));
      setSuccess('Purchase order issued.');
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to issue purchase order.');
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function run(): Promise<void> {
      try {
        if (tab === 'stock') {
          const res = await apiRequest<StockRow[]>('/api/v1/inventory/stock');
          if (!cancelled) setStock(res.data);
        } else if (tab === 'alerts') {
          const res = await apiRequest<ReorderAlertRow[]>('/api/v1/inventory/reorder-alerts');
          if (!cancelled) setReorderAlerts(res.data);
        } else if (tab === 'movements') {
          const res = await apiRequest<MovementRow[]>('/api/v1/inventory/movements');
          if (!cancelled) setMovements(res.data);
        } else if (tab === 'pos') {
          const res = await apiRequest<PurchaseOrder[]>('/api/v1/purchase-orders');
          if (!cancelled) setPos(res.data);
        } else {
          const res = await apiRequest<Supplier[]>('/api/v1/suppliers');
          if (!cancelled) setSuppliers(res.data);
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
    void run();
    return () => {
      cancelled = true;
    };
  }, [tab]);

  async function handleCreateSupplier(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<Supplier>('/api/v1/suppliers', {
        method: 'POST',
        body: JSON.stringify({ code: supCode, name: supName }),
      });
      setSuppliers((prev) => [res.data, ...prev]);
      setSupCode('');
      setSupName('');
      setSuccess('Supplier created.');
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create supplier.');
    }
  }

  return (
    <div>
      <div className="tabs">
        <button
          type="button"
          className={tab === 'stock' ? 'active' : ''}
          onClick={() => {
            setTab('stock');
          }}
        >
          Derived Stock Overview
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
          Purchase Orders
        </button>
        <button
          type="button"
          className={tab === 'suppliers' ? 'active' : ''}
          onClick={() => {
            setTab('suppliers');
          }}
        >
          Suppliers
        </button>
      </div>

      <AlertBanner kind="error" message={error} />
      <AlertBanner kind="success" message={success} />

      {tab === 'pos' && canWriteProcurement && (
        <form
          className="card"
          onSubmit={(e) => {
            void handleRecordGoodsReceipt(e);
          }}
        >
          <h3 style={{ marginTop: 0 }}>Record Goods Receipt</h3>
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
              Purchase Order ID *
              <input
                required
                value={grnPoId}
                onChange={(e) => {
                  setGrnPoId(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Location ID *
              <input
                required
                value={grnLocationId}
                onChange={(e) => {
                  setGrnLocationId(e.target.value);
                }}
              />
            </label>
            <label className="field">
              PO Item ID *
              <input
                required
                value={grnPoItemId}
                onChange={(e) => {
                  setGrnPoItemId(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Received Qty *
              <input
                required
                value={grnQty}
                onChange={(e) => {
                  setGrnQty(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn">
            Record Goods Receipt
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
              Name *
              <input
                required
                value={supName}
                onChange={(e) => {
                  setSupName(e.target.value);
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
          <DataTable
            columns={[
              { key: 'type', header: 'Item Type', render: (r) => r.itemType },
              {
                key: 'item',
                header: 'Item ID',
                render: (r) => r.rawMaterialId ?? r.productId ?? '-',
              },
              { key: 'loc', header: 'Location ID', render: (r) => r.locationId },
              { key: 'qty', header: 'On-Hand Qty', render: (r) => r.onHandQuantity },
            ]}
            rows={stock}
            rowKey={(r) => `${r.locationId}-${r.rawMaterialId ?? r.productId ?? ''}`}
            loading={loading}
            error={null}
          />
        )}

        {tab === 'alerts' && (
          <DataTable
            columns={[
              { key: 'sku', header: 'SKU', render: (r) => r.sku },
              { key: 'name', header: 'Raw Material', render: (r) => r.name },
              { key: 'unit', header: 'Unit', render: (r) => r.unitOfMeasure },
              { key: 'onHand', header: 'On Hand', render: (r) => String(r.onHand) },
              { key: 'threshold', header: 'Threshold', render: (r) => String(r.reorderThreshold) },
              { key: 'shortfall', header: 'Shortfall', render: (r) => String(r.shortfall) },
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
              {
                key: 'type',
                header: 'Movement',
                render: (r) => <StatusBadge status={r.movementType} />,
              },
              { key: 'item', header: 'Item Type', render: (r) => r.itemType },
              { key: 'loc', header: 'Location', render: (r) => r.location.name },
              { key: 'delta', header: 'Delta', render: (r) => r.quantityDelta },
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
              { key: 'po', header: 'PO #', render: (r) => r.poNumber },
              { key: 'sup', header: 'Supplier', render: (r) => r.supplier.name },
              { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
              { key: 'total', header: 'Total (INR)', render: (r) => r.totalAmount },
              ...(canWriteProcurement
                ? [
                    {
                      key: 'actions',
                      header: 'Actions',
                      render: (r: PurchaseOrder) =>
                        r.status === 'DRAFT' ? (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => {
                              void handleIssuePo(r.id);
                            }}
                          >
                            Issue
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

        {tab === 'suppliers' && (
          <DataTable
            columns={[
              { key: 'code', header: 'Code', render: (r) => r.code },
              { key: 'name', header: 'Name', render: (r) => r.name },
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
