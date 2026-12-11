import { type SyntheticEvent, useCallback, useEffect, useState } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { downloadCsv, formatInr, suggestDocCode } from '../components/ui/csvExport.ts';
import { DataTable, type Column } from '../components/ui/DataTable.tsx';
import { DocumentAttachmentsPanel } from '../components/ui/DocumentAttachmentsPanel.tsx';
import { Drawer } from '../components/ui/Drawer.tsx';
import {
  IconCheck,
  IconDownload,
  IconEye,
  IconOrders,
  IconPlus,
  IconPrinter,
  IconSearch,
} from '../components/ui/Icons.tsx';
import { KpiCard } from '../components/ui/KpiCard.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';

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

interface OrderDispatch {
  id: string;
  dispatchNumber: string;
  dispatchedAt: string;
  deliveredAt: string | null;
  quantityDispatched: string;
  carrier: string | null;
  trackingNumber: string | null;
}

interface SalesOrderItem {
  id: string;
  productId: string;
  quantity: string;
  unitPrice: string;
  lineTotal: string;
  product: { sku: string; name: string; unitOfMeasure?: string };
}

interface SalesOrder {
  id: string;
  orderNumber: string;
  status: string;
  orderDate: string;
  dueDate: string | null;
  totalAmount: string;
  notes: string | null;
  customer: { id: string; code: string; name: string; address?: string | null };
  items: SalesOrderItem[];
  dispatches: OrderDispatch[];
}

const NEXT_ORDER_STATUS: Readonly<Record<string, string | undefined>> = {
  DRAFT: 'CONFIRMED',
  CONFIRMED: 'IN_PRODUCTION',
  IN_PRODUCTION: 'FULFILLED',
};

type OrdersTab = 'orders' | 'customers' | 'products';
type DrawerKind = 'new-order' | 'new-customer' | 'new-product' | 'inspect-order' | null;

export function OrdersPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('orders:write');

  const [tab, setTab] = useState<OrdersTab>('orders');
  const [drawer, setDrawer] = useState<DrawerKind>(null);
  const [selectedOrder, setSelectedOrder] = useState<SalesOrder | null>(null);

  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // New Order Form
  const [orderNumber, setOrderNumber] = useState(() => suggestDocCode('SO'));
  const [customerId, setCustomerId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [lineProductId, setLineProductId] = useState('');
  const [lineQty, setLineQty] = useState('10');

  // Dispatch Form inside Inspect Drawer
  const [dispatchNumber, setDispatchNumber] = useState(() => suggestDocCode('DSP'));
  const [dispatchQty, setDispatchQty] = useState('');
  const [dispatchCarrier, setDispatchCarrier] = useState('BlueDart Surface');
  const [dispatchTracking, setDispatchTracking] = useState('');

  // New Customer Form
  const [custCode, setCustCode] = useState(() => suggestDocCode('CUST'));
  const [custName, setCustName] = useState('');
  const [custContact, setCustContact] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custAddress, setCustAddress] = useState('');

  // New Product Form
  const [prodSku, setProdSku] = useState(() => suggestDocCode('SKU'));
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState('Coconut Shell Craft');
  const [prodUom, setProdUom] = useState('PCS');
  const [prodPrice, setProdPrice] = useState('450');

  const fetchAll = useCallback(async () => {
    const [oRes, cRes, pRes] = await Promise.all([
      apiRequest<SalesOrder[]>('/api/v1/sales-orders?pageSize=100'),
      apiRequest<Customer[]>('/api/v1/customers?pageSize=100'),
      apiRequest<Product[]>('/api/v1/products?pageSize=100'),
    ]);
    return { orders: oRes.data, customers: cRes.data, products: pRes.data };
  }, []);

  const applyBundle = useCallback(
    (bundle: { orders: SalesOrder[]; customers: Customer[]; products: Product[] }) => {
      setOrders(bundle.orders);
      setCustomers(bundle.customers);
      setProducts(bundle.products);
      setCustomerId((prev) => prev || bundle.customers[0]?.id || '');
      setLineProductId((prev) => prev || bundle.products[0]?.id || '');
      setSelectedOrder((prev) =>
        prev ? (bundle.orders.find((o) => o.id === prev.id) ?? prev) : null,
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
      setError(err instanceof ApiClientError ? err.message : 'Failed to load orders data.');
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
          setError(err instanceof ApiClientError ? err.message : 'Failed to load orders data.');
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

  async function handleCreateOrder(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      await apiRequest('/api/v1/sales-orders', {
        method: 'POST',
        body: JSON.stringify({
          orderNumber,
          customerId,
          dueDate: dueDate || undefined,
          notes: notes || undefined,
          items: [{ productId: lineProductId, quantity: lineQty }],
        }),
      });
      setOrderNumber(suggestDocCode('SO'));
      setNotes('');
      setDrawer(null);
      setFeedback('Sales order created cleanly.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create order.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTransitionStatus(id: string, status: string): Promise<void> {
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/sales-orders/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setFeedback(`Order status updated to ${status.replaceAll('_', ' ')}.`);
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to transition order.');
    }
  }

  async function handleCreateDispatch(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    if (!selectedOrder) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/sales-orders/${selectedOrder.id}/dispatches`, {
        method: 'POST',
        body: JSON.stringify({
          dispatchNumber,
          quantityDispatched: dispatchQty || '1',
          carrier: dispatchCarrier || undefined,
          trackingNumber: dispatchTracking || undefined,
        }),
      });
      setDispatchNumber(suggestDocCode('DSP'));
      setDispatchQty('');
      setDispatchTracking('');
      setFeedback(`Dispatch recorded for ${selectedOrder.orderNumber}.`);
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to record dispatch.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMarkDelivered(orderId: string, dispatchId: string): Promise<void> {
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/sales-orders/${orderId}/dispatches/${dispatchId}/deliver`, {
        method: 'PATCH',
      });
      setFeedback('Shipment marked as delivered to buyer.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to mark delivery.');
    }
  }

  async function handleCreateCustomer(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/customers', {
        method: 'POST',
        body: JSON.stringify({
          code: custCode,
          name: custName,
          contactName: custContact || undefined,
          phone: custPhone || undefined,
          email: custEmail || undefined,
          address: custAddress || undefined,
        }),
      });
      setCustCode(suggestDocCode('CUST'));
      setCustName('');
      setCustContact('');
      setCustPhone('');
      setCustEmail('');
      setCustAddress('');
      setDrawer(null);
      setFeedback('Customer account added cleanly.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create customer.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateProduct(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/products', {
        method: 'POST',
        body: JSON.stringify({
          sku: prodSku,
          name: prodName,
          category: prodCategory || undefined,
          unitOfMeasure: prodUom,
          standardUnitPrice: prodPrice,
        }),
      });
      setProdSku(suggestDocCode('SKU'));
      setProdName('');
      setDrawer(null);
      setFeedback('Craft product SKU added cleanly.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create product.');
    } finally {
      setSubmitting(false);
    }
  }

  const normalizedSearch = searchTerm.trim().toLowerCase();

  const filteredOrders = orders.filter((o) => {
    const matchesStatus = statusFilter === 'ALL' || o.status === statusFilter;
    const matchesQuery =
      !normalizedSearch ||
      o.orderNumber.toLowerCase().includes(normalizedSearch) ||
      o.customer.name.toLowerCase().includes(normalizedSearch);
    return matchesStatus && matchesQuery;
  });

  const filteredCustomers = customers.filter(
    (c) =>
      !normalizedSearch ||
      c.name.toLowerCase().includes(normalizedSearch) ||
      c.code.toLowerCase().includes(normalizedSearch),
  );

  const filteredProducts = products.filter(
    (p) =>
      !normalizedSearch ||
      p.name.toLowerCase().includes(normalizedSearch) ||
      p.sku.toLowerCase().includes(normalizedSearch) ||
      (p.category ?? '').toLowerCase().includes(normalizedSearch),
  );

  const activeOrders = orders.filter((o) => o.status !== 'CANCELLED');
  const orderBookTotal = activeOrders.reduce((sum, o) => sum + Number(o.totalAmount), 0);
  const openOrdersCount = orders.filter(
    (o) => o.status !== 'FULFILLED' && o.status !== 'CANCELLED',
  ).length;
  const dispatchCount = orders.reduce((sum, o) => sum + o.dispatches.length, 0);

  const orderColumns: Column<SalesOrder>[] = [
    {
      key: 'orderNumber',
      header: 'Order & Date',
      render: (r) => (
        <div>
          <span className="cell-title mono">{r.orderNumber}</span>
          <span className="cell-sub">{new Date(r.orderDate).toLocaleDateString()}</span>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Buyer',
      render: (r) => (
        <div>
          <span className="cell-title">{r.customer.name}</span>
          <span className="cell-sub mono">{r.customer.code}</span>
        </div>
      ),
    },
    {
      key: 'items',
      header: 'Items',
      render: (r) => (
        <div>
          <span className="cell-title">{r.items[0]?.product.name ?? 'Custom line'}</span>
          <span className="cell-sub">
            {r.items.length} line(s) · {r.items.reduce((s, item) => s + Number(item.quantity), 0)}{' '}
            units
          </span>
        </div>
      ),
    },
    {
      key: 'total',
      header: 'Order Value',
      render: (r) => <strong className="mono">{formatInr(r.totalAmount)}</strong>,
    },
    {
      key: 'due',
      header: 'Due Date',
      render: (r) => (r.dueDate ? new Date(r.dueDate).toLocaleDateString() : 'Open'),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => {
        const next = NEXT_ORDER_STATUS[r.status];
        return (
          <div className="row-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setSelectedOrder(r);
                const firstQty = r.items[0]?.quantity ?? '1';
                setDispatchQty(firstQty);
                setDrawer('inspect-order');
              }}
            >
              <IconEye size={13} /> Inspect
            </button>
            {canWrite && next && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  void handleTransitionStatus(r.id, next);
                }}
              >
                Mark {next.replaceAll('_', ' ')}
              </button>
            )}
          </div>
        );
      },
    },
  ];

  const customerColumns: Column<Customer>[] = [
    {
      key: 'code',
      header: 'Code',
      render: (c) => <strong className="mono">{c.code}</strong>,
    },
    {
      key: 'name',
      header: 'Customer / B2B Partner',
      render: (c) => (
        <div>
          <span className="cell-title">{c.name}</span>
          <span className="cell-sub">{c.address ?? 'Location not recorded'}</span>
        </div>
      ),
    },
    {
      key: 'contact',
      header: 'Primary Contact',
      render: (c) => (
        <div>
          <span>{c.contactName ?? '—'}</span>
          <span className="cell-sub">{c.email ?? c.phone ?? ''}</span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (c) => <StatusBadge status={c.isActive ? 'ACTIVE' : 'INACTIVE'} />,
    },
  ];

  const productColumns: Column<Product>[] = [
    {
      key: 'sku',
      header: 'SKU',
      render: (p) => <strong className="mono">{p.sku}</strong>,
    },
    {
      key: 'name',
      header: 'Finished Craft Product',
      render: (p) => (
        <div>
          <span className="cell-title">{p.name}</span>
          <span className="cell-sub">{p.category ?? 'General Craft'}</span>
        </div>
      ),
    },
    {
      key: 'uom',
      header: 'Unit',
      render: (p) => <span className="mono">{p.unitOfMeasure}</span>,
    },
    {
      key: 'price',
      header: 'Standard Rate',
      render: (p) => <strong className="mono">{formatInr(p.standardUnitPrice)}</strong>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (p) => <StatusBadge status={p.isActive ? 'ACTIVE' : 'INACTIVE'} />,
    },
  ];

  return (
    <div>
      <div className="page-head">
        <div>
          <span className="page-eyebrow">
            <IconOrders size={12} /> Commercial &amp; Order-to-Cash
          </span>
          <h1>Orders, Buyers &amp; Dispatch</h1>
          <p className="page-subtitle">
            Track B2B craft orders, dispatch shipments, institutional buyers, and finished product
            pricing.
          </p>
        </div>

        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              downloadCsv(
                'kottravai-sales-orders.csv',
                ['Order Number', 'Customer', 'Order Date', 'Due Date', 'Status', 'Total (INR)'],
                filteredOrders.map((o) => [
                  o.orderNumber,
                  o.customer.name,
                  o.orderDate.slice(0, 10),
                  o.dueDate?.slice(0, 10) ?? '',
                  o.status,
                  o.totalAmount,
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
                  setDrawer('new-customer');
                }}
              >
                <IconPlus size={15} /> New Buyer
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setDrawer('new-product');
                }}
              >
                <IconPlus size={15} /> New SKU
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setDrawer('new-order');
                }}
              >
                <IconPlus size={15} /> New Sales Order
              </button>
            </>
          )}
        </div>
      </div>

      <AlertBanner kind="error" message={error} />
      <AlertBanner kind="success" message={feedback} />

      <div className="kpi-grid">
        <KpiCard
          label="Active Order Book"
          tone="brand"
          icon={<IconOrders size={16} />}
          value={formatInr(orderBookTotal)}
          sub={`${String(activeOrders.length)} non-cancelled orders`}
        />
        <KpiCard
          label="Open Pipeline Orders"
          value={openOrdersCount}
          sub="Confirmed, drafting & in production"
        />
        <KpiCard label="Recorded Dispatches" value={dispatchCount} sub="Across active orders" />
        <KpiCard
          label="Active Buyers &amp; SKUs"
          value={`${String(customers.length)} · ${String(products.length)}`}
          sub="B2B buyers · Finished craft catalog"
        />
      </div>

      <div className="pill-tabs" role="tablist" aria-label="Orders workspace views">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'orders'}
          className={`pill-tab ${tab === 'orders' ? 'active' : ''}`}
          onClick={() => {
            setTab('orders');
          }}
        >
          Sales Orders <span className="pill-count">{orders.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'customers'}
          className={`pill-tab ${tab === 'customers' ? 'active' : ''}`}
          onClick={() => {
            setTab('customers');
          }}
        >
          Buyers Directory <span className="pill-count">{customers.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'products'}
          className={`pill-tab ${tab === 'products' ? 'active' : ''}`}
          onClick={() => {
            setTab('products');
          }}
        >
          Craft Catalog (SKUs) <span className="pill-count">{products.length}</span>
        </button>
      </div>

      <section className="panel">
        <div className="filter-toolbar">
          <div className="filter-toolbar-left">
            <div className="input-icon-wrap">
              <IconSearch size={15} />
              <input
                type="search"
                aria-label="Filter table records"
                placeholder="Search by order number, buyer name, or SKU..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                }}
              />
            </div>
            {tab === 'orders' && (
              <select
                className="filter-select"
                aria-label="Filter order status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                }}
              >
                <option value="ALL">All Order Statuses</option>
                <option value="DRAFT">Draft</option>
                <option value="CONFIRMED">Confirmed</option>
                <option value="IN_PRODUCTION">In Production</option>
                <option value="FULFILLED">Fulfilled</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            )}
          </div>
          <span className="muted" style={{ fontSize: '0.82rem' }}>
            {tab === 'orders'
              ? `${String(filteredOrders.length)} orders shown`
              : tab === 'customers'
                ? `${String(filteredCustomers.length)} buyers shown`
                : `${String(filteredProducts.length)} SKUs shown`}
          </span>
        </div>

        {tab === 'orders' && (
          <DataTable
            columns={orderColumns}
            rows={filteredOrders}
            rowKey={(r) => r.id}
            loading={loading}
            error={null}
            emptyMessage="No sales orders match your current filters."
          />
        )}
        {tab === 'customers' && (
          <DataTable
            columns={customerColumns}
            rows={filteredCustomers}
            rowKey={(c) => c.id}
            loading={loading}
            error={null}
            emptyMessage="No customer records found."
          />
        )}
        {tab === 'products' && (
          <DataTable
            columns={productColumns}
            rows={filteredProducts}
            rowKey={(p) => p.id}
            loading={loading}
            error={null}
            emptyMessage="No craft SKUs found."
          />
        )}
      </section>

      {/* Slide-over Drawer: New Sales Order */}
      <Drawer
        open={drawer === 'new-order'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Create Sales Order"
        subtitle="Select buyer, craft SKU, quantity, and promised delivery window."
        icon={<IconOrders size={18} />}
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
            <button
              type="submit"
              form="new-order-form"
              className="btn"
              disabled={submitting || !customerId || !lineProductId}
            >
              {submitting ? 'Creating...' : 'Create Sales Order'}
            </button>
          </>
        }
      >
        <form
          id="new-order-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleCreateOrder(e);
          }}
        >
          <div className="form-grid">
            <div>
              <label htmlFor="so-num">Order Reference</label>
              <input
                id="so-num"
                className="mono"
                required
                value={orderNumber}
                onChange={(e) => {
                  setOrderNumber(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="so-due">Due Date</label>
              <input
                id="so-due"
                type="date"
                value={dueDate}
                onChange={(e) => {
                  setDueDate(e.target.value);
                }}
              />
            </div>
          </div>

          <div>
            <label htmlFor="so-cust">Buyer / Customer</label>
            <select
              id="so-cust"
              required
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
              }}
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>

          <p className="form-section-title">Primary Line Item</p>

          <div className="form-grid">
            <div>
              <label htmlFor="so-prod">Craft Product SKU</label>
              <select
                id="so-prod"
                required
                value={lineProductId}
                onChange={(e) => {
                  setLineProductId(e.target.value);
                }}
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku}) — {formatInr(p.standardUnitPrice)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="so-qty">Quantity</label>
              <input
                id="so-qty"
                type="number"
                step="1"
                min="1"
                required
                value={lineQty}
                onChange={(e) => {
                  setLineQty(e.target.value);
                }}
              />
            </div>
          </div>

          <div>
            <label htmlFor="so-notes">Special Packaging / Export Notes</label>
            <textarea
              id="so-notes"
              rows={2}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
              }}
              placeholder="Optional buyer instructions or cluster routing preference..."
            />
          </div>
        </form>
      </Drawer>

      {/* Slide-over Drawer: New Buyer */}
      <Drawer
        open={drawer === 'new-customer'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Register Institutional Buyer"
        subtitle="Add a retail partner, corporate gifting buyer, or export account."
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
            <button type="submit" form="new-cust-form" className="btn" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Buyer'}
            </button>
          </>
        }
      >
        <form
          id="new-cust-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleCreateCustomer(e);
          }}
        >
          <div className="form-grid">
            <div>
              <label htmlFor="c-code">Buyer Code</label>
              <input
                id="c-code"
                className="mono"
                required
                value={custCode}
                onChange={(e) => {
                  setCustCode(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="c-name">Organization Name</label>
              <input
                id="c-name"
                required
                value={custName}
                onChange={(e) => {
                  setCustName(e.target.value);
                }}
                placeholder="e.g., EarthWeave Retail Collective"
              />
            </div>
          </div>
          <div className="form-grid">
            <div>
              <label htmlFor="c-contact">Contact Person</label>
              <input
                id="c-contact"
                value={custContact}
                onChange={(e) => {
                  setCustContact(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="c-phone">Phone</label>
              <input
                id="c-phone"
                value={custPhone}
                onChange={(e) => {
                  setCustPhone(e.target.value);
                }}
              />
            </div>
          </div>
          <div>
            <label htmlFor="c-email">Email Address</label>
            <input
              id="c-email"
              type="email"
              value={custEmail}
              onChange={(e) => {
                setCustEmail(e.target.value);
              }}
            />
          </div>
          <div>
            <label htmlFor="c-addr">Shipping Address</label>
            <textarea
              id="c-addr"
              rows={2}
              value={custAddress}
              onChange={(e) => {
                setCustAddress(e.target.value);
              }}
            />
          </div>
        </form>
      </Drawer>

      {/* Slide-over Drawer: New SKU */}
      <Drawer
        open={drawer === 'new-product'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Add Finished Craft SKU"
        subtitle="Define catalog pricing and unit of measure."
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
            <button type="submit" form="new-prod-form" className="btn" disabled={submitting}>
              {submitting ? 'Adding...' : 'Add Product'}
            </button>
          </>
        }
      >
        <form
          id="new-prod-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleCreateProduct(e);
          }}
        >
          <div className="form-grid">
            <div>
              <label htmlFor="p-sku">SKU Code</label>
              <input
                id="p-sku"
                className="mono"
                required
                value={prodSku}
                onChange={(e) => {
                  setProdSku(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="p-uom">Unit of Measure</label>
              <input
                id="p-uom"
                required
                value={prodUom}
                onChange={(e) => {
                  setProdUom(e.target.value);
                }}
              />
            </div>
          </div>
          <div>
            <label htmlFor="p-name">Product Title</label>
            <input
              id="p-name"
              required
              value={prodName}
              onChange={(e) => {
                setProdName(e.target.value);
              }}
              placeholder="e.g., Carved Coconut Shell Serving Bowl Set"
            />
          </div>
          <div className="form-grid">
            <div>
              <label htmlFor="p-cat">Craft Category</label>
              <input
                id="p-cat"
                value={prodCategory}
                onChange={(e) => {
                  setProdCategory(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor="p-price">Standard Unit Price (INR)</label>
              <input
                id="p-price"
                type="number"
                step="0.01"
                min="1"
                required
                value={prodPrice}
                onChange={(e) => {
                  setProdPrice(e.target.value);
                }}
              />
            </div>
          </div>
        </form>
      </Drawer>

      {/* Slide-over Drawer: Order Invoice, Dispatch & Documents */}
      <Drawer
        open={drawer === 'inspect-order' && selectedOrder !== null}
        onClose={() => {
          setDrawer(null);
        }}
        size="xl"
        title={selectedOrder ? `Order ${selectedOrder.orderNumber}` : 'Order Details'}
        subtitle={
          selectedOrder ? `${selectedOrder.customer.name} · Printable Order & Dispatch` : ''
        }
        footer={
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              window.print();
            }}
          >
            <IconPrinter size={15} /> Print Order Invoice Slip
          </button>
        }
      >
        {selectedOrder && (
          <div className="form-stack">
            <div className="slip-sheet">
              <div className="slip-header">
                <div>
                  <strong style={{ fontSize: '1.1rem' }}>KOTTRAVAI RURAL ENTERPRISE ERP</strong>
                  <div className="cell-sub">Order &amp; Fulfillment Advice Slip</div>
                </div>
                <StatusBadge status={selectedOrder.status} />
              </div>

              <div className="slip-meta-grid">
                <div>
                  <span className="kpi-label">Order Reference</span>
                  <div className="mono" style={{ fontWeight: 700 }}>
                    {selectedOrder.orderNumber}
                  </div>
                </div>
                <div>
                  <span className="kpi-label">Buyer</span>
                  <div style={{ fontWeight: 700 }}>{selectedOrder.customer.name}</div>
                </div>
                <div>
                  <span className="kpi-label">Order Date</span>
                  <div>{new Date(selectedOrder.orderDate).toLocaleDateString()}</div>
                </div>
                <div>
                  <span className="kpi-label">Due Date</span>
                  <div>
                    {selectedOrder.dueDate
                      ? new Date(selectedOrder.dueDate).toLocaleDateString()
                      : 'Open schedule'}
                  </div>
                </div>
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>Craft Item</th>
                      <th>Qty</th>
                      <th>Unit Rate</th>
                      <th>Line Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedOrder.items.map((item) => (
                      <tr key={item.id}>
                        <td className="mono">{item.product.sku}</td>
                        <td>{item.product.name}</td>
                        <td className="mono">{item.quantity}</td>
                        <td className="mono">{formatInr(item.unitPrice)}</td>
                        <td className="mono">
                          <strong>{formatInr(item.lineTotal)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  marginTop: '0.85rem',
                  fontSize: '1.05rem',
                }}
              >
                <span>
                  Grand Total:{' '}
                  <strong className="mono">{formatInr(selectedOrder.totalAmount)}</strong>
                </span>
              </div>
            </div>

            <div className="panel" style={{ marginBottom: 0 }}>
              <div className="panel-head">
                <div>
                  <h3>Shipments &amp; Dispatches ({selectedOrder.dispatches.length})</h3>
                  <p>Track outgoing logistics and confirm customer delivery.</p>
                </div>
              </div>

              {selectedOrder.dispatches.length > 0 && (
                <div className="table-wrap" style={{ marginBottom: '0.9rem' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Dispatch #</th>
                        <th>Qty</th>
                        <th>Carrier &amp; Tracking</th>
                        <th>State</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedOrder.dispatches.map((d) => (
                        <tr key={d.id}>
                          <td className="mono">{d.dispatchNumber}</td>
                          <td className="mono">{d.quantityDispatched}</td>
                          <td>
                            {d.carrier ?? 'Local Courier'}
                            {d.trackingNumber ? ` · ${d.trackingNumber}` : ''}
                          </td>
                          <td>
                            {d.deliveredAt ? (
                              <StatusBadge status="DELIVERED" />
                            ) : canWrite ? (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => {
                                  void handleMarkDelivered(selectedOrder.id, d.id);
                                }}
                              >
                                <IconCheck size={13} /> Confirm Delivered
                              </button>
                            ) : (
                              <StatusBadge status="DISPATCHED" />
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {canWrite && selectedOrder.status !== 'CANCELLED' && (
                <form
                  className="form-grid"
                  onSubmit={(e) => {
                    void handleCreateDispatch(e);
                  }}
                >
                  <div>
                    <label htmlFor="dsp-num">Dispatch Number</label>
                    <input
                      id="dsp-num"
                      className="mono"
                      required
                      value={dispatchNumber}
                      onChange={(e) => {
                        setDispatchNumber(e.target.value);
                      }}
                    />
                  </div>
                  <div>
                    <label htmlFor="dsp-qty">Qty Dispatched</label>
                    <input
                      id="dsp-qty"
                      type="number"
                      step="1"
                      min="1"
                      required
                      value={dispatchQty}
                      onChange={(e) => {
                        setDispatchQty(e.target.value);
                      }}
                    />
                  </div>
                  <div>
                    <label htmlFor="dsp-car">Carrier</label>
                    <input
                      id="dsp-car"
                      value={dispatchCarrier}
                      onChange={(e) => {
                        setDispatchCarrier(e.target.value);
                      }}
                    />
                  </div>
                  <div>
                    <label htmlFor="dsp-trk">Tracking / LR #</label>
                    <input
                      id="dsp-trk"
                      value={dispatchTracking}
                      onChange={(e) => {
                        setDispatchTracking(e.target.value);
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                    <button type="submit" className="btn" disabled={submitting}>
                      Record Dispatch
                    </button>
                  </div>
                </form>
              )}
            </div>

            <DocumentAttachmentsPanel
              entityType="SalesOrder"
              entityId={selectedOrder.id}
              canWrite={canWrite}
            />
          </div>
        )}
      </Drawer>
    </div>
  );
}
