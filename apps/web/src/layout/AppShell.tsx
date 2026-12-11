import { useEffect, useState, type ReactNode, type SyntheticEvent } from 'react';
import { apiRequest } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';

export type NavSection =
  | 'dashboard'
  | 'orders'
  | 'procurement'
  | 'production'
  | 'quality'
  | 'artisans'
  | 'bom'
  | 'org'
  | 'assistant';

interface NavItem {
  id: NavSection;
  label: string;
  group: 'Command & AI' | 'Commercial & Supply' | 'Shop Floor & Quality' | 'Workforce & Governance';
  requiredPermission?: string;
}

const NAV_ITEMS: readonly NavItem[] = [
  { id: 'dashboard', label: 'Executive Dashboard', group: 'Command & AI' },
  { id: 'assistant', label: 'Kottravai AI Copilot', group: 'Command & AI' },
  {
    id: 'orders',
    label: 'Orders & Dispatches',
    group: 'Commercial & Supply',
    requiredPermission: 'orders:read',
  },
  {
    id: 'procurement',
    label: 'Procurement & Stock',
    group: 'Commercial & Supply',
    requiredPermission: 'procurement:read',
  },
  {
    id: 'bom',
    label: 'BOM & Cost Planning',
    group: 'Shop Floor & Quality',
    requiredPermission: 'production:read',
  },
  {
    id: 'production',
    label: 'Production & Work Logs',
    group: 'Shop Floor & Quality',
    requiredPermission: 'production:read',
  },
  {
    id: 'quality',
    label: 'Quality Control',
    group: 'Shop Floor & Quality',
    requiredPermission: 'quality:read',
  },
  {
    id: 'artisans',
    label: 'Artisans & Payroll',
    group: 'Workforce & Governance',
    requiredPermission: 'artisans:read',
  },
  { id: 'org', label: 'Clusters, Users & Audit', group: 'Workforce & Governance' },
];

const NAV_GROUPS: readonly NavItem['group'][] = [
  'Command & AI',
  'Commercial & Supply',
  'Shop Floor & Quality',
  'Workforce & Governance',
];

interface AlertBucket {
  kind: string;
  count: number;
  label: string;
}

interface NotificationSummary {
  totalAlerts: number;
  alerts?: AlertBucket[];
}

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

interface SearchResultsPayload {
  customers?: Array<{ id: string; code: string; name: string }>;
  products?: Array<{ id: string; sku: string; name: string }>;
  salesOrders?: Array<{ id: string; orderNumber: string; status: string }>;
  suppliers?: Array<{ id: string; code: string; name: string }>;
  purchaseOrders?: Array<{ id: string; poNumber: string; status: string }>;
  rawMaterials?: Array<{ id: string; sku: string; name: string }>;
  productionBatches?: Array<{ id: string; batchNumber: string; status: string }>;
  artisans?: Array<{ id: string; artisanCode: string; fullName: string }>;
}

const ALERT_SECTION_MAP: Record<string, NavSection> = {
  orders: 'orders',
  procurement: 'procurement',
  quality: 'quality',
  payments: 'artisans',
};

export function AppShell({
  activeSection,
  onNavigate,
  children,
}: {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  children: ReactNode;
}) {
  const { user, logout, hasPermission } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [alertSummary, setAlertSummary] = useState<NotificationSummary>({
    totalAlerts: 0,
    alerts: [],
  });
  const [inboxOpen, setInboxOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResultsPayload | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadAlerts(): Promise<void> {
      try {
        const res = await apiRequest<NotificationSummary>('/api/v1/notifications/summary');
        if (!cancelled) {
          setAlertSummary(res.data);
        }
      } catch {
        // Ignore transient alert fetch failures
      }
    }
    void loadAlerts();
    return () => {
      cancelled = true;
    };
  }, [activeSection]);

  async function toggleInbox(): Promise<void> {
    const next = !inboxOpen;
    setInboxOpen(next);
    setSearchOpen(false);
    if (next) {
      try {
        const res = await apiRequest<NotificationItem[]>('/api/v1/notifications?limit=20');
        setNotifications(res.data);
      } catch {
        // ignore transient error
      }
    }
  }

  async function markNotificationRead(id: string): Promise<void> {
    try {
      await apiRequest(`/api/v1/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    } catch {
      // ignore
    }
  }

  async function markAllRead(): Promise<void> {
    try {
      await apiRequest('/api/v1/notifications/read-all', { method: 'PATCH' });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // ignore
    }
  }

  async function handleSearch(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    setSearchError(null);
    setInboxOpen(false);
    try {
      const res = await apiRequest<SearchResultsPayload>(
        `/api/v1/search?q=${encodeURIComponent(trimmed)}`,
      );
      setSearchResults(res.data);
      setSearchOpen(true);
    } catch {
      setSearchResults(null);
      setSearchError('Search unavailable');
      setSearchOpen(true);
    }
  }

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.requiredPermission || hasPermission(item.requiredPermission),
  );

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const searchBuckets: readonly (readonly unknown[] | undefined)[] = searchResults
    ? [
        searchResults.customers,
        searchResults.products,
        searchResults.salesOrders,
        searchResults.suppliers,
        searchResults.purchaseOrders,
        searchResults.rawMaterials,
        searchResults.productionBatches,
        searchResults.artisans,
      ]
    : [];
  const totalSearchHits = searchBuckets.reduce((sum, arr) => sum + (arr?.length ?? 0), 0);

  function navigateTo(section: NavSection): void {
    setSidebarOpen(false);
    setSearchOpen(false);
    setInboxOpen(false);
    onNavigate(section);
  }

  return (
    <div className="erp-layout">
      <div
        className={`mobile-backdrop ${sidebarOpen ? 'open' : ''}`}
        onClick={() => {
          setSidebarOpen(false);
        }}
        aria-hidden="true"
      />

      <aside className={`erp-sidebar ${sidebarOpen ? 'open' : ''}`} aria-label="Primary Navigation">
        <div className="erp-brand">
          <div className="brand-mark">
            <div className="brand-emblem" aria-hidden="true">
              K
            </div>
            <div>
              <strong>Kottravai ERP</strong>
              <span>Enterprise Operations</span>
            </div>
          </div>
        </div>

        <nav className="erp-nav">
          {NAV_GROUPS.map((group) => {
            const groupItems = visibleItems.filter((i) => i.group === group);
            if (groupItems.length === 0) return null;
            return (
              <div key={group}>
                <div className="nav-group-label">{group}</div>
                {groupItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={activeSection === item.id ? 'active' : ''}
                    onClick={() => {
                      navigateTo(item.id);
                    }}
                  >
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            );
          })}
        </nav>

        <div className="sidebar-footer-card">
          <div>
            <strong>Role:</strong> {user?.roleCode ?? 'USER'}
          </div>
          <div>
            <strong>Scope:</strong>{' '}
            {hasPermission('cluster:read_all')
              ? 'All Artisan Clusters'
              : user?.clusterId
                ? 'Assigned Cluster'
                : 'Restricted'}
          </div>
        </div>
      </aside>

      <div className="erp-main">
        <header className="erp-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm mobile-menu-btn"
              onClick={() => {
                setSidebarOpen((prev) => !prev);
              }}
            >
              Menu
            </button>
            <strong>
              {visibleItems.find((i) => i.id === activeSection)?.label ?? 'Kottravai ERP'}
            </strong>
          </div>

          <div className="global-search-wrap">
            <form
              onSubmit={(e) => {
                void handleSearch(e);
              }}
              style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}
            >
              <input
                type="search"
                aria-label="Global search"
                placeholder="Search orders, SKUs, suppliers, batches, artisans..."
                style={{ flex: 1 }}
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (!e.target.value.trim()) setSearchOpen(false);
                }}
              />
              <button type="submit" className="btn btn-secondary btn-sm">
                Search
              </button>
            </form>

            {searchOpen && (
              <div className="search-popover" role="region" aria-label="Search results">
                <div className="card-header-row" style={{ marginBottom: '0.4rem' }}>
                  <strong>
                    {searchError ?? `Found ${String(totalSearchHits)} matching record(s)`}
                  </strong>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setSearchOpen(false);
                    }}
                  >
                    Close
                  </button>
                </div>

                {!searchError && searchResults && totalSearchHits === 0 && (
                  <p
                    style={{ margin: '0.25rem 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}
                  >
                    No matching records found for "{searchQuery.trim()}".
                  </p>
                )}

                {searchResults?.salesOrders?.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    className="search-result-btn"
                    onClick={() => {
                      navigateTo('orders');
                    }}
                  >
                    <span>
                      <strong>Order:</strong> {o.orderNumber}
                    </span>
                    <span className="badge">{o.status}</span>
                  </button>
                ))}
                {searchResults?.customers?.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="search-result-btn"
                    onClick={() => {
                      navigateTo('orders');
                    }}
                  >
                    <span>
                      <strong>Customer:</strong> {c.code} — {c.name}
                    </span>
                    <span>Orders →</span>
                  </button>
                ))}
                {searchResults?.products?.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="search-result-btn"
                    onClick={() => {
                      navigateTo('orders');
                    }}
                  >
                    <span>
                      <strong>Product:</strong> {p.sku} — {p.name}
                    </span>
                    <span>Catalog →</span>
                  </button>
                ))}
                {searchResults?.purchaseOrders?.map((po) => (
                  <button
                    key={po.id}
                    type="button"
                    className="search-result-btn"
                    onClick={() => {
                      navigateTo('procurement');
                    }}
                  >
                    <span>
                      <strong>PO:</strong> {po.poNumber}
                    </span>
                    <span className="badge">{po.status}</span>
                  </button>
                ))}
                {searchResults?.rawMaterials?.map((rm) => (
                  <button
                    key={rm.id}
                    type="button"
                    className="search-result-btn"
                    onClick={() => {
                      navigateTo('procurement');
                    }}
                  >
                    <span>
                      <strong>Material:</strong> {rm.sku} — {rm.name}
                    </span>
                    <span>Stock →</span>
                  </button>
                ))}
                {searchResults?.suppliers?.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="search-result-btn"
                    onClick={() => {
                      navigateTo('procurement');
                    }}
                  >
                    <span>
                      <strong>Supplier:</strong> {s.code} — {s.name}
                    </span>
                    <span>Suppliers →</span>
                  </button>
                ))}
                {searchResults?.productionBatches?.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className="search-result-btn"
                    onClick={() => {
                      navigateTo('production');
                    }}
                  >
                    <span>
                      <strong>Batch:</strong> {b.batchNumber}
                    </span>
                    <span className="badge">{b.status}</span>
                  </button>
                ))}
                {searchResults?.artisans?.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className="search-result-btn"
                    onClick={() => {
                      navigateTo('artisans');
                    }}
                  >
                    <span>
                      <strong>Artisan:</strong> {a.artisanCode} — {a.fullName}
                    </span>
                    <span>Artisans →</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                title="Pending operational alerts & inbox"
                onClick={() => {
                  void toggleInbox();
                }}
              >
                Alerts: {alertSummary.totalAlerts}
              </button>

              {inboxOpen && (
                <div className="alerts-popover" role="region" aria-label="Operational Alerts">
                  <div className="card-header-row" style={{ marginBottom: '0.5rem' }}>
                    <strong>Operational Alerts & Inbox</strong>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            void markAllRead();
                          }}
                        >
                          Mark All Read
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setInboxOpen(false);
                        }}
                      >
                        Close
                      </button>
                    </div>
                  </div>

                  {alertSummary.alerts && alertSummary.alerts.length > 0 && (
                    <div style={{ marginBottom: '0.75rem' }}>
                      <div
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          color: 'var(--text-muted)',
                          textTransform: 'uppercase',
                          marginBottom: '0.25rem',
                        }}
                      >
                        Action Queues
                      </div>
                      {alertSummary.alerts.map((bucket) => (
                        <button
                          key={bucket.kind}
                          type="button"
                          className="search-result-btn"
                          onClick={() => {
                            navigateTo(ALERT_SECTION_MAP[bucket.kind] ?? 'dashboard');
                          }}
                        >
                          <span>{bucket.label}</span>
                          <span className="badge warning">{bucket.count}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  <div
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      color: 'var(--text-muted)',
                      textTransform: 'uppercase',
                      marginBottom: '0.25rem',
                    }}
                  >
                    Recent Notifications
                  </div>
                  {notifications.length === 0 ? (
                    <p
                      style={{
                        margin: '0.25rem 0 0',
                        fontSize: '0.84rem',
                        color: 'var(--text-muted)',
                      }}
                    >
                      No recent notifications.
                    </p>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        style={{
                          padding: '0.5rem 0',
                          borderBottom: '1px solid var(--border)',
                          opacity: n.isRead ? 0.6 : 1,
                        }}
                      >
                        <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>{n.title}</div>
                        <div style={{ fontSize: '0.79rem', color: 'var(--text-muted)' }}>
                          {n.message}
                        </div>
                        {!n.isRead && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ marginTop: '0.35rem' }}
                            onClick={() => {
                              void markNotificationRead(n.id);
                            }}
                          >
                            Mark Read
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              <strong style={{ color: 'var(--text)' }}>{user?.fullName}</strong> ({user?.roleCode})
            </span>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                void logout();
              }}
            >
              Sign out
            </button>
          </div>
        </header>

        <main className="erp-content">{children}</main>

        <footer className="erp-footer">
          <div>
            <strong>Kottravai Rural Manufacturing ERP</strong> • Read-Only AI Copilot Active •{' '}
            {hasPermission('cluster:read_all') ? 'Global Scope' : 'Cluster-Scoped Access'}
          </div>
          <div className="erp-footer-links">
            {visibleItems.slice(0, 6).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  navigateTo(item.id);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </footer>
      </div>
    </div>
  );
}
