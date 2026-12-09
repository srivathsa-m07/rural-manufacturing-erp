import type { PaginationMeta } from '@kottravai/shared';
import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { DataTable } from '../components/ui/DataTable.tsx';
import { DocumentAttachmentsPanel } from '../components/ui/DocumentAttachmentsPanel.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';

interface Customer {
  id: string;
  code: string;
  name: string;
  contactName: string | null;
  phone: string | null;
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

interface SalesOrder {
  id: string;
  orderNumber: string;
  status: string;
  totalAmount: string;
  orderDate: string;
  customer: { name: string };
}

type Tab = 'customers' | 'products' | 'orders';

export function OrdersPage() {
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

  const [custCode, setCustCode] = useState('');
  const [custName, setCustName] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodUom, setProdUom] = useState('PCS');
  const [prodPrice, setProdPrice] = useState('');

  const [orderNumber, setOrderNumber] = useState('');
  const [orderCustomerId, setOrderCustomerId] = useState('');
  const [orderProductId, setOrderProductId] = useState('');
  const [orderQty, setOrderQty] = useState('1');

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
        const res = await apiRequest<SalesOrder[]>(`/api/v1/sales-orders?page=${String(page)}`);
        setOrders(res.data);
        setMeta(res.meta);
      }
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load data.');
    } finally {
      setLoading(false);
    }
  }, [page, tab]);

  useEffect(() => {
    let cancelled = false;
    async function run(): Promise<void> {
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
          const res = await apiRequest<SalesOrder[]>(`/api/v1/sales-orders?page=${String(page)}`);
          if (!cancelled) {
            setOrders(res.data);
            setMeta(res.meta);
          }
        }
        if (!cancelled) setError(null);
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof ApiClientError ? err.message : 'Failed to load data.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [page, tab]);

  async function handleCreateCustomer(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/api/v1/customers', {
        method: 'POST',
        body: JSON.stringify({ code: custCode, name: custName }),
      });
      setCustCode('');
      setCustName('');
      setSuccess('Customer created.');
      await loadData();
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
          sku: prodSku,
          name: prodName,
          unitOfMeasure: prodUom,
          standardUnitPrice: prodPrice,
        }),
      });
      setProdSku('');
      setProdName('');
      setProdPrice('');
      setSuccess('Product created.');
      await loadData();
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
          orderNumber,
          customerId: orderCustomerId,
          items: [{ productId: orderProductId, quantity: orderQty }],
        }),
      });
      setOrderNumber('');
      setOrderQty('1');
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
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update order status.');
    }
  }

  const [selectedOrder, setSelectedOrder] = useState<{
    id: string;
    orderNumber: string;
    status: string;
    totalAmount: string;
    customer: { name: string };
    dispatches?: Array<{
      id: string;
      dispatchNumber: string;
      quantityDispatched: string;
      carrier: string | null;
      status: string;
      deliveredDate: string | null;
    }>;
  } | null>(null);
  const [dispatchNumber, setDispatchNumber] = useState('');
  const [dispatchQty, setDispatchQty] = useState('');
  const [dispatchCarrier, setDispatchCarrier] = useState('');

  async function loadOrderDetail(id: string): Promise<void> {
    setError(null);
    try {
      const res = await apiRequest<typeof selectedOrder>(`/api/v1/sales-orders/${id}`);
      setSelectedOrder(res.data);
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
        }),
      });
      setDispatchNumber('');
      setDispatchQty('');
      setDispatchCarrier('');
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

  return (
    <div>
      <div className="tabs">
        <button
          type="button"
          className={tab === 'orders' ? 'active' : ''}
          onClick={() => {
            setTab('orders');
            setPage(1);
          }}
        >
          Sales Orders
        </button>
        <button
          type="button"
          className={tab === 'customers' ? 'active' : ''}
          onClick={() => {
            setTab('customers');
            setPage(1);
          }}
        >
          Customers
        </button>
        <button
          type="button"
          className={tab === 'products' ? 'active' : ''}
          onClick={() => {
            setTab('products');
            setPage(1);
          }}
        >
          Products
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
          <h3 style={{ marginTop: 0 }}>New Sales Order</h3>
          <div className="form-grid">
            <label className="field">
              Order # *
              <input
                required
                value={orderNumber}
                onChange={(e) => {
                  setOrderNumber(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Customer ID *
              <input
                required
                value={orderCustomerId}
                onChange={(e) => {
                  setOrderCustomerId(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Product ID *
              <input
                required
                value={orderProductId}
                onChange={(e) => {
                  setOrderProductId(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Quantity *
              <input
                required
                value={orderQty}
                onChange={(e) => {
                  setOrderQty(e.target.value);
                }}
              />
            </label>
          </div>
          <button type="submit" className="btn">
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
                value={custCode}
                onChange={(e) => {
                  setCustCode(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Name *
              <input
                required
                value={custName}
                onChange={(e) => {
                  setCustName(e.target.value);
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
          <h3 style={{ marginTop: 0 }}>New Product</h3>
          <div className="form-grid">
            <label className="field">
              SKU *
              <input
                required
                value={prodSku}
                onChange={(e) => {
                  setProdSku(e.target.value);
                }}
              />
            </label>
            <label className="field">
              Name *
              <input
                required
                value={prodName}
                onChange={(e) => {
                  setProdName(e.target.value);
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
          <DataTable
            columns={[
              { key: 'num', header: 'Order #', render: (r) => r.orderNumber },
              { key: 'cust', header: 'Customer', render: (r) => r.customer.name },
              { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
              { key: 'total', header: 'Total (INR)', render: (r) => r.totalAmount },
              ...(canWrite
                ? [
                    {
                      key: 'actions',
                      header: 'Actions',
                      render: (r: SalesOrder) => (
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => {
                              void loadOrderDetail(r.id);
                            }}
                          >
                            Manage
                          </button>
                          {r.status === 'DRAFT' && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => {
                                void handleOrderStatus(r.id, 'CONFIRMED');
                              }}
                            >
                              Confirm
                            </button>
                          )}
                        </div>
                      ),
                    },
                  ]
                : []),
            ]}
            rows={orders}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
            {...(meta ? { meta } : {})}
            onPageChange={setPage}
          />
        )}

        {tab === 'orders' && selectedOrder && (
          <div className="card" style={{ marginTop: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>
                Order {selectedOrder.orderNumber} — {selectedOrder.customer.name}
              </h3>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setSelectedOrder(null);
                }}
              >
                Close
              </button>
            </div>
            <p>
              Status: <StatusBadge status={selectedOrder.status} /> | Total: INR{' '}
              {selectedOrder.totalAmount}
            </p>
            {canWrite &&
              (selectedOrder.status === 'CONFIRMED' ||
                selectedOrder.status === 'IN_PRODUCTION') && (
                <form
                  onSubmit={(e) => {
                    void handleCreateDispatch(e);
                  }}
                  style={{ marginBottom: '1rem' }}
                >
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
                        value={dispatchCarrier}
                        onChange={(e) => {
                          setDispatchCarrier(e.target.value);
                        }}
                      />
                    </label>
                  </div>
                  <button type="submit" className="btn">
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
                          render: (d: NonNullable<typeof selectedOrder.dispatches>[number]) =>
                            d.status !== 'DELIVERED' ? (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => {
                                  void handleMarkDelivered(selectedOrder.id, d.id);
                                }}
                              >
                                Mark Delivered
                              </button>
                            ) : (
                              'Delivered'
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
              { key: 'code', header: 'Code', render: (r) => r.code },
              { key: 'name', header: 'Name', render: (r) => r.name },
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

        {tab === 'orders' && selectedOrder && (
          <div className="card" style={{ marginTop: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>
                Order {selectedOrder.orderNumber} — {selectedOrder.customer.name}
              </h3>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setSelectedOrder(null);
                }}
              >
                Close
              </button>
            </div>
            <p>
              Status: <StatusBadge status={selectedOrder.status} /> | Total: INR{' '}
              {selectedOrder.totalAmount}
            </p>
            {canWrite &&
              (selectedOrder.status === 'CONFIRMED' ||
                selectedOrder.status === 'IN_PRODUCTION') && (
                <form
                  onSubmit={(e) => {
                    void handleCreateDispatch(e);
                  }}
                  style={{ marginBottom: '1rem' }}
                >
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
                        value={dispatchCarrier}
                        onChange={(e) => {
                          setDispatchCarrier(e.target.value);
                        }}
                      />
                    </label>
                  </div>
                  <button type="submit" className="btn">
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
                          render: (d: NonNullable<typeof selectedOrder.dispatches>[number]) =>
                            d.status !== 'DELIVERED' ? (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => {
                                  void handleMarkDelivered(selectedOrder.id, d.id);
                                }}
                              >
                                Mark Delivered
                              </button>
                            ) : (
                              'Delivered'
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

        {tab === 'products' && (
          <DataTable
            columns={[
              { key: 'sku', header: 'SKU', render: (r) => r.sku },
              { key: 'name', header: 'Name', render: (r) => r.name },
              { key: 'uom', header: 'Unit', render: (r) => r.unitOfMeasure },
              { key: 'price', header: 'Price (INR)', render: (r) => r.standardUnitPrice },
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
