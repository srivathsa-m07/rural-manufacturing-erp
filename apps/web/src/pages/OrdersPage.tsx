import type { PaginationMeta } from '@kottravai/shared';
import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { DataTable } from '../components/ui/DataTable.tsx';
import { DocumentAttachmentsPanel } from '../components/ui/DocumentAttachmentsPanel.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { downloadCsv, formatInr, suggestDocCode } from '../components/ui/csvExport.ts';

interface Customer {
  id: string;
  code: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  isActive: boolean;
}

interface Product {
  id: string;
  sku: string;
  name: string;
  category: string | null;
  unitOfMeasure: string;
  standardUnitPrice: string;
  isActive: boolean;
}

interface SalesOrderLineItem {
  id: string;
  quantity: string;
  unitPrice: string;
  lineTotal: string;
  product: { id: string; sku: string; name: string; unitOfMeasure: string };
}

interface OrderDispatchRow {
  id: string;
  dispatchNumber: string;
  dispatchedDate: string;
  deliveredDate: string | null;
  carrier: string | null;
  trackingNumber: string | null;
  quantityDispatched: string;
  status: string;
}

interface SalesOrder {
  id: string;
  orderNumber: string;
  status: string;
  totalAmount: string;
  orderDate: string;
  dueDate: string | null;
  notes: string | null;
  customer: { id: string; code: string; name: string; phone?: string | null };
  items?: SalesOrderLineItem[];
  dispatches?: OrderDispatchRow[];
}

interface OrderDraftLine {
  productId: string;
  quantity: string;
  unitPrice: string;
}

type Tab = 'orders' | 'customers' | 'products';

function isOrderOverdue(order: SalesOrder): boolean {
  if (!order.dueDate) return false;
  if (order.status === 'FULFILLED' || order.status === 'CANCELLED') return false;
  return new Date(order.dueDate).getTime() < Date.now();
}

export function OrdersPage({ onAskAi }: { onAskAi?: (prompt: string) => void } = {}) {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('orders:write');
  const [tab, setTab] = useState<Tab>('orders');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');

  const [custCode, setCustCode] = useState('');
  const [custName, setCustName] = useState('');
  const [custContact, setCustContact] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custAddress, setCustAddress] = useState('');

  const [prodSku, setProdSku] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState('');
  const [prodUom, setProdUom] = useState('PIECE');
  const [prodPrice, setProdPrice] = useState('');

  const [orderNumber, setOrderNumber] = useState(() => suggestDocCode('SO'));
  const [orderCustomerId, setOrderCustomerId] = useState('');
  const [orderDueDate, setOrderDueDate] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [orderLines, setOrderLines] = useState<OrderDraftLine[]>([
    { productId: '', quantity: '1', unitPrice: '' },
  ]);

  const [selectedOrder, setSelectedOrder] = useState<SalesOrder | null>(null);
  const [dispatchNumber, setDispatchNumber] = useState(() => suggestDocCode('DSP'));
  const [dispatchQty, setDispatchQty] = useState('');
  const [dispatchCarrier, setDispatchCarrier] = useState('');
  const [dispatchTracking, setDispatchTracking] = useState('');

  const loadReferenceLookups = useCallback(async () => {
    try {
      const [custRes, prodRes] = await Promise.all([
        apiRequest<Customer[]>('/api/v1/customers?page=1&pageSize=100'),
        apiRequest<Product[]>('/api/v1/products?page=1&pageSize=100'),
      ]);
      setCustomers(custRes.data);
      setProducts(prodRes.data);
      const firstCust = custRes.data[0];
      if (firstCust) setOrderCustomerId((prev) => prev || firstCust.id);
      const firstProd = prodRes.data[0];
      if (firstProd) {
        setOrderLines((prev) =>
          prev.map((line, idx) =>
            idx === 0 && !line.productId
              ? { ...line, productId: firstProd.id, unitPrice: firstProd.standardUnitPrice }
              : line,
          ),
        );
      }
    } catch {
      // ignore background lookup refresh error; main table loader reports errors
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (tab === 'customers') {
        const res = await apiRequest<Customer[]>(`/api/v1/customers?page=${String(page)}`);
        setCustomers(res.data);
        setMeta(res.meta);
      } else if (tab === 'products') {
        const res = await apiRequest<Product[]>(`/api/v1/products?page=${String(page)}`);
        setProducts(res.data);
        setMeta(res.meta);
      } else {
        const statusParam = statusFilter ? `&status=${encodeURIComponent(statusFilter)}` : '';
        const res = await apiRequest<SalesOrder[]>(
          `/api/v1/sales-orders?page=${String(page)}${statusParam}`,
        );
        setOrders(res.data);
        setMeta(res.meta);
      }
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load orders data.');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, tab]);

  useEffect(() => {
    let cancelled = false;
    async function runLookups(): Promise<void> {
      try {
        const [custRes, prodRes] = await Promise.all([
          apiRequest<Customer[]>('/api/v1/customers?page=1&pageSize=100'),
          apiRequest<Product[]>('/api/v1/products?page=1&pageSize=100'),
        ]);
        if (cancelled) return;
        setCustomers(custRes.data);
        setProducts(prodRes.data);
        const firstCust = custRes.data[0];
        if (firstCust) setOrderCustomerId((prev) => prev || firstCust.id);
        const firstProd = prodRes.data[0];
        if (firstProd) {
          setOrderLines((prev) =>
            prev.map((line, idx) =>
              idx === 0 && !line.productId
                ? { ...line, productId: firstProd.id, unitPrice: firstProd.standardUnitPrice }
                : line,
            ),
          );
        }
      } catch {
        // ignore background lookup refresh error
      }
    }
    void runLookups();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function runTab(): Promise<void> {
      try {
        if (tab === 'customers') {
          const res = await apiRequest<Customer[]>(`/api/v1/customers?page=${String(page)}`);
          if (!cancelled) {
            setCustomers(res.data);
            setMeta(res.meta);
          }
        } else if (tab === 'products') {
          const res = await apiRequest<Product[]>(`/api/v1/products?page=${String(page)}`);
          if (!cancelled) {
            setProducts(res.data);
            setMeta(res.meta);
          }
        } else {
          const statusParam = statusFilter ? `&status=${encodeURIComponent(statusFilter)}` : '';
          const res = await apiRequest<SalesOrder[]>(
            `/api/v1/sales-orders?page=${String(page)}${statusParam}`,
          );
          if (!cancelled) {
            setOrders(res.data);
            setMeta(res.meta);
          }
        }
        if (!cancelled) setError(null);
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof ApiClientError ? err.message : 'Failed to load orders data.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void runTab();
    return () => {
      cancelled = true;
    };
  }, [page, statusFilter, tab]);

  function handleOrderLineProductChange(index: number, productId: string): void {
    const prod = products.find((p) => p.id === productId);
    setOrderLines((prev) =>
      prev.map((line, i) =>
        i === index
          ? { ...line, productId, unitPrice: prod?.standardUnitPrice ?? line.unitPrice }
          : line,
      ),
    );
  }

  function handleAddOrderLine(): void {
    const firstProd = products[0];
    setOrderLines((prev) => [
      ...prev,
      {
        productId: firstProd?.id ?? '',
        quantity: '1',
        unitPrice: firstProd?.standardUnitPrice ?? '',
      },
    ]);
  }

  function handleRemoveOrderLine(index: number): void {
    setOrderLines((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));
  }

  const estimatedOrderTotal = orderLines.reduce((sum, line) => {
    const qty = Number(line.quantity || 0);
    const price = Number(line.unitPrice || 0);
    return sum + (Number.isFinite(qty) && Number.isFinite(price) ? qty * price : 0);
  }, 0);

  async function handleCreateCustomer(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/api/v1/customers', {
        method: 'POST',
        body: JSON.stringify({
          code: custCode.trim(),
          name: custName.trim(),
          ...(custContact.trim() ? { contactName: custContact.trim() } : {}),
          ...(custPhone.trim() ? { phone: custPhone.trim() } : {}),
          ...(custEmail.trim() ? { email: custEmail.trim() } : {}),
          ...(custAddress.trim() ? { address: custAddress.trim() } : {}),
        }),
      });
      setCustCode('');
      setCustName('');
      setCustContact('');
      setCustPhone('');
      setCustEmail('');
      setCustAddress('');
      setSuccess('Customer created.');
      await Promise.all([loadData(), loadReferenceLookups()]);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create customer.');
    }
  }

  async function handleCreateProduct(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/api/v1/products', {
        method: 'POST',
        body: JSON.stringify({
          sku: prodSku.trim(),
          name: prodName.trim(),
          ...(prodCategory.trim() ? { category: prodCategory.trim() } : {}),
          unitOfMeasure: prodUom.trim(),
          standardUnitPrice: prodPrice.trim(),
        }),
      });
      setProdSku('');
      setProdName('');
      setProdCategory('');
      setProdPrice('');
      setSuccess('Product created.');
      await Promise.all([loadData(), loadReferenceLookups()]);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create product.');
    }
  }

  async function handleCreateOrder(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/api/v1/sales-orders', {
        method: 'POST',
        body: JSON.stringify({
          orderNumber: orderNumber.trim(),
          customerId: orderCustomerId,
          ...(orderDueDate ? { dueDate: orderDueDate } : {}),
          ...(orderNotes.trim() ? { notes: orderNotes.trim() } : {}),
          items: orderLines.map((line) => ({
            productId: line.productId,
            quantity: line.quantity,
            ...(line.unitPrice.trim() ? { unitPrice: line.unitPrice.trim() } : {}),
          })),
        }),
      });
      setOrderNumber(suggestDocCode('SO'));
      setOrderDueDate('');
      setOrderNotes('');
      setOrderLines([
        {
          productId: products[0]?.id ?? '',
          quantity: '1',
          unitPrice: products[0]?.standardUnitPrice ?? '',
        },
      ]);
      setSuccess('Sales order created.');
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create sales order.');
    }
  }

  async function handleOrderStatus(id: string, status: string): Promise<void> {
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/api/v1/sales-orders/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setSuccess(`Order status updated to ${status}.`);
      await loadData();
      if (selectedOrder?.id === id) {
        await loadOrderDetail(id);
      }
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update order status.');
    }
  }

  async function loadOrderDetail(id: string): Promise<void> {
    setError(null);
    try {
      const res = await apiRequest<SalesOrder>(`/api/v1/sales-orders/${id}`);
      setSelectedOrder(res.data);
      setDispatchNumber(suggestDocCode('DSP'));
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load order detail.');
    }
  }

  async function handleCreateDispatch(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    if (!selectedOrder) return;
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/api/v1/sales-orders/${selectedOrder.id}/dispatches`, {
        method: 'POST',
        body: JSON.stringify({
          dispatchNumber: dispatchNumber.trim(),
          quantityDispatched: dispatchQty,
          ...(dispatchCarrier.trim() ? { carrier: dispatchCarrier.trim() } : {}),
          ...(dispatchTracking.trim() ? { trackingNumber: dispatchTracking.trim() } : {}),
        }),
      });
      setDispatchNumber(suggestDocCode('DSP'));
      setDispatchQty('');
      setDispatchCarrier('');
      setDispatchTracking('');
      setSuccess('Dispatch recorded.');
      await loadOrderDetail(selectedOrder.id);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to record dispatch.');
    }
  }

  async function handleMarkDelivered(orderId: string, dispatchId: string): Promise<void> {
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/api/v1/sales-orders/${orderId}/dispatches/${dispatchId}/deliver`, {
        method: 'PATCH',
      });
      setSuccess('Dispatch marked delivered and order closed.');
      await loadOrderDetail(orderId);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to mark delivered.');
    }
  }

  function handleExportOrders(): void {
    downloadCsv(
      'kottravai-sales-orders.csv',
      ['Order #', 'Customer', 'Status', 'Order Date', 'Due Date', 'Total (INR)', 'Dispatches'],
      orders.map((o) => [
        o.orderNumber,
        o.customer.name,
        o.status,
        o.orderDate.slice(0, 10),
        o.dueDate ? o.dueDate.slice(0, 10) : '',
        o.totalAmount,
        o.dispatches?.length ?? 0,
      ]),
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Orders, Customers & Product Catalog</h1>
          <p>
            Create multi-line B2B sales orders, monitor due dates, and fulfill shipments with
            carrier tracking.
          </p>
        </div>
        <div className="page-actions">
          {tab === 'orders' && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleExportOrders}
              disabled={orders.length === 0}
            >
              Export Orders CSV
            </button>
          )}
          {onAskAi && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                onAskAi('Show pending sales orders and highlight any overdue deliveries.');
              }}
            >
              Ask AI: Order Risks
            </button>
          )}
        </div>
      </div>

      <div className="tabs">
        <button
          type="button"
          className={tab === 'orders' ? 'active' : ''}
          onClick={() => {
            setTab('orders');
            setPage(1);
          }}
        >
          Sales Orders ({orders.length})
        </button>
        <button
          type="button"
          className={tab === 'customers' ? 'active' : ''}
          onClick={() => {
            setTab('customers');
            setPage(1);
          }}
        >
          Customers ({customers.length})
        </button>
        <button
          type="button"
          className={tab === 'products' ? 'active' : ''}
          onClick={() => {
            setTab('products');
            setPage(1);
          }}
        >
          Products ({products.length})
        </button>
      </div>

      <AlertBanner kind="error" message={error} />
      <AlertBanner kind="success" message={success} />

      {tab === 'orders' && canWrite && (
        <form
          className="card"
          onSubmit={(e) => {
            void handleCreateOrder(e);
          }}
        >
          <div className="card-header-row">
            <h3>New Multi-Line Sales Order</h3>
            <strong>Estimated Total: {formatInr(estimatedOrderTotal)}</strong>
          </div>
          <div className="form-grid">
            <label className="field">
              Order Number *
              <input
                required
                value={orderNumber}
                onChange={(e) => {
                  setOrderNumber(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Customer *
              <select
                required
                value={orderCustomerId}
                onChange={(e) => {
                  setOrderCustomerId(e.target.value);
                }}
              >
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Due Date
              <input
                type="date"
                value={orderDueDate}
                onChange={(e) => {
                  setOrderDueDate(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Notes
              <input
                placeholder="Packaging or buyer instructions"
                value={orderNotes}
                onChange={(e) => {
                  setOrderNotes(e.target.value);
                }}
              />
            </label>
          </div>

          <div className="line-items-box">
            <div className="card-header-row" style={{ marginBottom: '0.5rem' }}>
              <strong style={{ fontSize: '0.86rem' }}>Order Line Items</strong>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleAddOrderLine}
              >
                + Add Line Item
              </button>
            </div>
            {orderLines.map((line, idx) => (
              <div key={idx} className="line-item-row">
                <label className="field">
                  Product *
                  <select
                    required
                    value={line.productId}
                    onChange={(e) => {
                      handleOrderLineProductChange(idx, e.target.value);
                    }}
                  >
                    <option value="">Select product...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} — {p.name} ({formatInr(p.standardUnitPrice)}/{p.unitOfMeasure})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Quantity *
                  <input
                    type="number"
                    min="0.001"
                    step="0.001"
                    required
                    value={line.quantity}
                    onChange={(e) => {
                      setOrderLines((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, quantity: e.target.value } : item,
                        ),
                      );
                    }}
                  />
                </label>
                <label className="field">
                  Unit Price (INR)
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={line.unitPrice}
                    onChange={(e) => {
                      setOrderLines((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, unitPrice: e.target.value } : item,
                        ),
                      );
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    handleRemoveOrderLine(idx);
                  }}
                  disabled={orderLines.length === 1}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>

          <button type="submit" className="btn" disabled={!orderCustomerId}>
            Create Sales Order
          </button>
        </form>
      )}

      {tab === 'customers' && canWrite && (
        <form
          className="card"
          onSubmit={(e) => {
            void handleCreateCustomer(e);
          }}
        >
          <h3 style={{ marginTop: 0 }}>New Customer</h3>
          <div className="form-grid">
            <label className="field">
              Code *
              <input
                required
                placeholder="CUST-001"
                value={custCode}
                onChange={(e) => {
                  setCustCode(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Company Name *
              <input
                required
                value={custName}
                onChange={(e) => {
                  setCustName(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Contact Person
              <input
                value={custContact}
                onChange={(e) => {
                  setCustContact(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Phone
              <input
                value={custPhone}
                onChange={(e) => {
                  setCustPhone(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Email
              <input
                type="email"
                value={custEmail}
                onChange={(e) => {
                  setCustEmail(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Address
              <input
                value={custAddress}
                onChange={(e) => {
                  setCustAddress(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn">
            Create Customer
          </button>
        </form>
      )}

      {tab === 'products' && canWrite && (
        <form
          className="card"
          onSubmit={(e) => {
            void handleCreateProduct(e);
          }}
        >
          <h3 style={{ marginTop: 0 }}>New Product SKU</h3>
          <div className="form-grid">
            <label className="field">
              SKU *
              <input
                required
                placeholder="PRD-ITEM-01"
                value={prodSku}
                onChange={(e) => {
                  setProdSku(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Product Name *
              <input
                required
                value={prodName}
                onChange={(e) => {
                  setProdName(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Category
              <input
                placeholder="Apparel / Home Decor"
                value={prodCategory}
                onChange={(e) => {
                  setProdCategory(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Unit *
              <input
                required
                value={prodUom}
                onChange={(e) => {
                  setProdUom(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Standard Price (INR) *
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={prodPrice}
                onChange={(e) => {
                  setProdPrice(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn">
            Create Product
          </button>
        </form>
      )}

      <div className="card">
        {tab === 'orders' && (
          <>
            <div className="card-header-row">
              <h2>Sales Orders</h2>
              <label className="field" style={{ minWidth: '180px' }}>
                Filter Status
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All Statuses</option>
                  <option value="DRAFT">DRAFT</option>
                  <option value="CONFIRMED">CONFIRMED</option>
                  <option value="IN_PRODUCTION">IN_PRODUCTION</option>
                  <option value="FULFILLED">FULFILLED</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
              </label>
            </div>

            <DataTable
              columns={[
                { key: 'num', header: 'Order #', render: (r) => <strong>{r.orderNumber}</strong> },
                { key: 'cust', header: 'Customer', render: (r) => r.customer.name },
                {
                  key: 'due',
                  header: 'Due Date',
                  render: (r) => (
                    <span style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}>
                      {r.dueDate ? r.dueDate.slice(0, 10) : '-'}
                      {isOrderOverdue(r) && <StatusBadge status="OVERDUE" />}
                    </span>
                  ),
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (r) => <StatusBadge status={r.status} />,
                },
                { key: 'total', header: 'Total', render: (r) => formatInr(r.totalAmount) },
                {
                  key: 'actions',
                  header: 'Actions',
                  render: (r: SalesOrder) => (
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          void loadOrderDetail(r.id);
                        }}
                      >
                        Manage
                      </button>
                      {canWrite && r.status === 'DRAFT' && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            void handleOrderStatus(r.id, 'CONFIRMED');
                          }}
                        >
                          Confirm
                        </button>
                      )}
                      {canWrite && r.status === 'CONFIRMED' && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            void handleOrderStatus(r.id, 'IN_PRODUCTION');
                          }}
                        >
                          Start Prod
                        </button>
                      )}
                    </div>
                  ),
                },
              ]}
              rows={orders}
              rowKey={(r) => r.id}
              loading={loading}
              error={null}
              {...(meta ? { meta } : {})}
              onPageChange={setPage}
            />
          </>
        )}

        {tab === 'orders' && selectedOrder && (
          <div className="card" style={{ marginTop: '1.25rem', background: 'var(--bg)' }}>
            <div className="card-header-row">
              <div>
                <h3>
                  Order {selectedOrder.orderNumber} — {selectedOrder.customer.name}
                </h3>
                <p
                  style={{ margin: '0.2rem 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}
                >
                  Ordered: {selectedOrder.orderDate.slice(0, 10)} • Due:{' '}
                  {selectedOrder.dueDate ? selectedOrder.dueDate.slice(0, 10) : 'Not set'}{' '}
                  {selectedOrder.notes ? `• ${selectedOrder.notes}` : ''}
                </p>
              </div>
              <div className="page-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    window.print();
                  }}
                >
                  Print Order Slip
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setSelectedOrder(null);
                  }}
                >
                  Close
                </button>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                gap: '0.75rem',
                alignItems: 'center',
                flexWrap: 'wrap',
                marginBottom: '1rem',
              }}
            >
              <StatusBadge status={selectedOrder.status} />
              {isOrderOverdue(selectedOrder) && <StatusBadge status="OVERDUE" />}
              <strong>Total: {formatInr(selectedOrder.totalAmount)}</strong>
              {canWrite && selectedOrder.status === 'CONFIRMED' && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    void handleOrderStatus(selectedOrder.id, 'IN_PRODUCTION');
                  }}
                >
                  Move to Production
                </button>
              )}
              {canWrite &&
                selectedOrder.status !== 'FULFILLED' &&
                selectedOrder.status !== 'CANCELLED' && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      void handleOrderStatus(selectedOrder.id, 'CANCELLED');
                    }}
                  >
                    Cancel Order
                  </button>
                )}
            </div>

            {selectedOrder.items && selectedOrder.items.length > 0 && (
              <div style={{ marginBottom: '1rem' }}>
                <DataTable
                  columns={[
                    { key: 'sku', header: 'SKU', render: (i) => i.product.sku },
                    { key: 'prod', header: 'Product', render: (i) => i.product.name },
                    {
                      key: 'qty',
                      header: 'Qty',
                      render: (i) => `${i.quantity} ${i.product.unitOfMeasure}`,
                    },
                    { key: 'price', header: 'Unit Price', render: (i) => formatInr(i.unitPrice) },
                    { key: 'total', header: 'Line Total', render: (i) => formatInr(i.lineTotal) },
                  ]}
                  rows={selectedOrder.items}
                  rowKey={(i) => i.id}
                  loading={false}
                  error={null}
                />
              </div>
            )}

            {canWrite &&
              (selectedOrder.status === 'CONFIRMED' ||
                selectedOrder.status === 'IN_PRODUCTION') && (
                <form
                  onSubmit={(e) => {
                    void handleCreateDispatch(e);
                  }}
                  style={{ marginBottom: '1rem' }}
                >
                  <h4>Record Shipment / Dispatch</h4>
                  <div className="form-grid">
                    <label className="field">
                      Dispatch # *
                      <input
                        required
                        value={dispatchNumber}
                        onChange={(e) => {
                          setDispatchNumber(e.target.value);
                        }}
                      />
                    </label>
                    <label className="field">
                      Quantity Dispatched *
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        required
                        value={dispatchQty}
                        onChange={(e) => {
                          setDispatchQty(e.target.value);
                        }}
                      />
                    </label>
                    <label className="field">
                      Carrier
                      <input
                        placeholder="BlueDart / TCI Express"
                        value={dispatchCarrier}
                        onChange={(e) => {
                          setDispatchCarrier(e.target.value);
                        }}
                      />
                    </label>
                    <label className="field">
                      Tracking #
                      <input
                        value={dispatchTracking}
                        onChange={(e) => {
                          setDispatchTracking(e.target.value);
                        }}
                      />
                    </label>
                  </div>
                  <button type="submit" className="btn btn-sm">
                    Record Dispatch
                  </button>
                </form>
              )}

            {selectedOrder.dispatches && selectedOrder.dispatches.length > 0 && (
              <DataTable
                columns={[
                  { key: 'num', header: 'Dispatch #', render: (d) => d.dispatchNumber },
                  { key: 'qty', header: 'Qty', render: (d) => d.quantityDispatched },
                  { key: 'carrier', header: 'Carrier', render: (d) => d.carrier ?? '-' },
                  { key: 'track', header: 'Tracking #', render: (d) => d.trackingNumber ?? '-' },
                  {
                    key: 'status',
                    header: 'Status',
                    render: (d) => <StatusBadge status={d.status} />,
                  },
                  ...(canWrite
                    ? [
                        {
                          key: 'deliver',
                          header: 'Action',
                          render: (d: OrderDispatchRow) =>
                            d.status !== 'DELIVERED' ? (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  void handleMarkDelivered(selectedOrder.id, d.id);
                                }}
                              >
                                Mark Delivered
                              </button>
                            ) : (
                              (d.deliveredDate?.slice(0, 10) ?? 'Delivered')
                            ),
                        },
                      ]
                    : []),
                ]}
                rows={selectedOrder.dispatches}
                rowKey={(d) => d.id}
                loading={false}
                error={null}
              />
            )}

            <DocumentAttachmentsPanel
              entityType="SalesOrder"
              entityId={selectedOrder.id}
              canWrite={canWrite}
            />
          </div>
        )}

        {tab === 'customers' && (
          <DataTable
            columns={[
              { key: 'code', header: 'Code', render: (r) => <strong>{r.code}</strong> },
              { key: 'name', header: 'Customer', render: (r) => r.name },
              { key: 'contact', header: 'Contact', render: (r) => r.contactName ?? '-' },
              { key: 'phone', header: 'Phone', render: (r) => r.phone ?? '-' },
              { key: 'addr', header: 'Location', render: (r) => r.address ?? '-' },
              {
                key: 'active',
                header: 'Status',
                render: (r) => <StatusBadge status={r.isActive ? 'ACTIVE' : 'INACTIVE'} />,
              },
            ]}
            rows={customers}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
            {...(meta ? { meta } : {})}
            onPageChange={setPage}
          />
        )}

        {tab === 'products' && (
          <DataTable
            columns={[
              { key: 'sku', header: 'SKU', render: (r) => <strong>{r.sku}</strong> },
              { key: 'name', header: 'Product Name', render: (r) => r.name },
              { key: 'cat', header: 'Category', render: (r) => r.category ?? '-' },
              { key: 'uom', header: 'Unit', render: (r) => r.unitOfMeasure },
              { key: 'price', header: 'Price', render: (r) => formatInr(r.standardUnitPrice) },
              {
                key: 'active',
                header: 'Status',
                render: (r) => <StatusBadge status={r.isActive ? 'ACTIVE' : 'INACTIVE'} />,
              },
            ]}
            rows={products}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
            {...(meta ? { meta } : {})}
            onPageChange={setPage}
          />
        )}
      </div>
    </div>
  );
}
