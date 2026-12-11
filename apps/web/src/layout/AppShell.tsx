import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type SyntheticEvent,
  type ReactNode,
} from 'react';
import { apiRequest } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { NAV_GROUPS, NAV_ITEMS, type NavSection } from '../components/layout/navConfig.ts';
import {
  BrandMark,
  IconArtisans,
  IconBell,
  IconBom,
  IconDashboard,
  IconLogOut,
  IconMenu,
  IconOrders,
  IconOrg,
  IconProcurement,
  IconProduction,
  IconQuality,
  IconSearch,
  IconShield,
  IconSparkles,
  IconX,
} from '../components/ui/Icons.tsx';

interface SearchResults {
  customers?: Array<{ id: string; code: string; name: string }>;
  products?: Array<{ id: string; sku: string; name: string }>;
  salesOrders?: Array<{ id: string; orderNumber: string; status: string }>;
  suppliers?: Array<{ id: string; code: string; name: string }>;
  purchaseOrders?: Array<{ id: string; poNumber: string; status: string }>;
  rawMaterials?: Array<{ id: string; sku: string; name: string }>;
  productionBatches?: Array<{ id: string; batchNumber: string; status: string }>;
  artisans?: Array<{ id: string; artisanCode: string; fullName: string }>;
}

interface NotificationAlertItem {
  kind: string;
  count: number;
  label: string;
}

interface UserNotification {
  id: string;
  kind: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

function initialsOf(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 0) return 'K';
  const first = parts[0]?.[0] ?? 'K';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

function renderNavIcon(id: NavSection): ReactNode {
  switch (id) {
    case 'dashboard':
      return <IconDashboard size={17} />;
    case 'orders':
      return <IconOrders size={17} />;
    case 'procurement':
      return <IconProcurement size={17} />;
    case 'production':
      return <IconProduction size={17} />;
    case 'bom':
      return <IconBom size={17} />;
    case 'quality':
      return <IconQuality size={17} />;
    case 'artisans':
      return <IconArtisans size={17} />;
    case 'org':
      return <IconOrg size={17} />;
    case 'assistant':
      return <IconSparkles size={17} />;
  }
}

export function AppShell({
  active,
  onNavigate,
  children,
}: {
  active: NavSection;
  onNavigate: (next: NavSection) => void;
  children: ReactNode;
}) {
  const { user, logout, hasPermission } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alertCount, setAlertCount] = useState<number>(0);
  const [alerts, setAlerts] = useState<NotificationAlertItem[]>([]);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.permission || hasPermission(item.permission),
  );

  const currentNav = visibleItems.find((item) => item.id === active) ?? visibleItems[0];

  const loadInbox = useCallback(async () => {
    const [summaryRes, notifRes] = await Promise.all([
      apiRequest<{ totalAlerts: number; alerts: NotificationAlertItem[] }>(
        '/api/v1/notifications/summary',
      ),
      apiRequest<UserNotification[]>('/api/v1/notifications'),
    ]);
    return {
      alerts: summaryRes.data.alerts,
      totalAlerts: summaryRes.data.totalAlerts,
      notifications: notifRes.data,
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function run(): Promise<void> {
      try {
        const inbox = await loadInbox();
        if (!cancelled) {
          setAlerts(inbox.alerts);
          setNotifications(inbox.notifications);
          const unread = inbox.notifications.filter((n) => !n.isRead).length;
          setAlertCount(inbox.totalAlerts + unread);
        }
      } catch {
        // Non-blocking background header indicator
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [loadInbox]);

  useEffect(() => {
    function handleShortcut(e: KeyboardEvent): void {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setAlertsOpen(false);
        setMobileMenuOpen(false);
      }
    }
    window.addEventListener('keydown', handleShortcut);
    return () => {
      window.removeEventListener('keydown', handleShortcut);
    };
  }, []);

  async function refreshInbox(): Promise<void> {
    try {
      const inbox = await loadInbox();
      setAlerts(inbox.alerts);
      setNotifications(inbox.notifications);
      const unread = inbox.notifications.filter((n) => !n.isRead).length;
      setAlertCount(inbox.totalAlerts + unread);
    } catch {
      // Ignore header reload failures
    }
  }

  async function handleMarkRead(id: string): Promise<void> {
    try {
      await apiRequest(`/api/v1/notifications/${id}/read`, { method: 'PATCH' });
      await refreshInbox();
    } catch {
      // Ignore
    }
  }

  async function handleMarkAllRead(): Promise<void> {
    try {
      await apiRequest('/api/v1/notifications/read-all', { method: 'PATCH' });
      await refreshInbox();
    } catch {
      // Ignore
    }
  }

  async function handleSearch(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResults(null);
      setSearchOpen(false);
      return;
    }
    setSearching(true);
    setSearchOpen(true);
    setAlertsOpen(false);
    try {
      const res = await apiRequest<SearchResults>(
        `/api/v1/search?q=${encodeURIComponent(trimmed)}`,
      );
      setSearchResults(res.data);
    } catch {
      setSearchResults({});
    } finally {
      setSearching(false);
    }
  }

  function jumpToSection(section: NavSection): void {
    onNavigate(section);
    setSearchOpen(false);
    setAlertsOpen(false);
    setMobileMenuOpen(false);
  }

  function mapAlertSection(kind: string): NavSection {
    if (kind === 'orders') return 'orders';
    if (kind === 'procurement') return 'procurement';
    if (kind === 'quality') return 'quality';
    if (kind === 'payments') return 'artisans';
    return 'dashboard';
  }

  return (
    <div className="shell">
      {mobileMenuOpen && (
        <div
          className="mobile-backdrop"
          onClick={() => {
            setMobileMenuOpen(false);
          }}
        />
      )}

      <aside
        className={`sidebar ${mobileMenuOpen ? 'mobile-open' : ''}`}
        aria-label="Main Navigation"
      >
        <div className="brand-lockup">
          <BrandMark size={32} />
          <div>
            <strong>Kottravai ERP</strong>
            <span>Craft Enterprise OS</span>
          </div>
          <button
            type="button"
            className="btn-icon mobile-menu-btn"
            style={{
              marginLeft: 'auto',
              background: 'rgba(255,255,255,0.08)',
              borderColor: 'rgba(255,255,255,0.14)',
              color: '#fff',
            }}
            aria-label="Close navigation menu"
            onClick={() => {
              setMobileMenuOpen(false);
            }}
          >
            <IconX size={16} />
          </button>
        </div>

        <nav style={{ flex: 1 }}>
          {NAV_GROUPS.map((groupName) => {
            const groupItems = visibleItems.filter((item) => item.group === groupName);
            if (groupItems.length === 0) return null;

            return (
              <div key={groupName} className="nav-group">
                <div className="nav-group-label">{groupName}</div>
                {groupItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-btn ${active === item.id ? 'active' : ''}`}
                    onClick={() => {
                      jumpToSection(item.id);
                    }}
                  >
                    {renderNavIcon(item.id)}
                    <span>{item.label}</span>
                    {item.isAi && <span className="nav-pill-ai">AI</span>}
                  </button>
                ))}
              </div>
            );
          })}
        </nav>

        <div className="sidebar-foot">
          <strong>{user?.fullName ?? 'Authorized User'}</strong>
          <span>
            {user?.roleCode ?? 'STAFF'} ·{' '}
            {user?.clusterId ? 'Cluster Scoped' : 'All Clusters Access'}
          </span>
        </div>
      </aside>

      <div className="workspace-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="btn-icon mobile-menu-btn"
              aria-label="Open navigation menu"
              onClick={() => {
                setMobileMenuOpen(true);
              }}
            >
              <IconMenu size={18} />
            </button>
            <div>
              <div className="topbar-section-title">{currentNav?.label ?? 'Workspace'}</div>
              <div className="topbar-breadcrumb">{currentNav?.description ?? 'Kottravai ERP'}</div>
            </div>
          </div>

          <div className="topbar-search-wrap">
            <form
              className="topbar-search-bar"
              onSubmit={(e) => {
                void handleSearch(e);
              }}
            >
              <IconSearch size={15} color="var(--muted)" />
              <input
                ref={searchInputRef}
                type="search"
                aria-label="Search across ERP records"
                placeholder="Search orders, POs, batches, artisans, materials..."
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (!e.target.value.trim()) setSearchOpen(false);
                }}
              />
              <span className="search-kbd">Ctrl+K</span>
              <button type="submit" className="btn btn-sm" disabled={searching}>
                {searching ? '...' : 'Go'}
              </button>
            </form>

            {searchOpen && searchResults && (
              <div
                className="popover-card search-popover"
                role="region"
                aria-label="Search Results"
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '0.6rem',
                  }}
                >
                  <strong style={{ fontSize: '0.88rem' }}>
                    Matches for &ldquo;{query.trim()}&rdquo;
                  </strong>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setSearchOpen(false);
                    }}
                  >
                    Close
                  </button>
                </div>

                {!searchResults.salesOrders?.length &&
                  !searchResults.purchaseOrders?.length &&
                  !searchResults.productionBatches?.length &&
                  !searchResults.artisans?.length &&
                  !searchResults.customers?.length &&
                  !searchResults.products?.length &&
                  !searchResults.suppliers?.length &&
                  !searchResults.rawMaterials?.length && (
                    <p className="muted" style={{ margin: '0.4rem 0', fontSize: '0.85rem' }}>
                      No matching authorized ERP records found.
                    </p>
                  )}

                {searchResults.salesOrders?.map((o) => (
                  <button
                    key={`so-${o.id}`}
                    type="button"
                    className="search-result-btn"
                    onClick={() => {
                      jumpToSection('orders');
                    }}
                  >
                    <div>
                      <strong className="mono">{o.orderNumber}</strong>
                      <span className="cell-sub">Sales Order · {o.status}</span>
                    </div>
                    <span className="badge badge-info">Orders</span>
                  </button>
                ))}

                {searchResults.customers?.map((c) => (
                  <button
                    key={`cust-${c.id}`}
                    type="button"
                    className="search-result-btn"
                    onClick={() => {
                      jumpToSection('orders');
                    }}
                  >
                    <div>
                      <strong>{c.name}</strong>
                      <span className="cell-sub mono">{c.code} · Customer</span>
                    </div>
                    <span className="badge badge-neutral">Buyer</span>
                  </button>
                ))}

                {searchResults.products?.map((p) => (
                  <button
                    key={`prod-${p.id}`}
                    type="button"
                    className="search-result-btn"
                    onClick={() => {
                      jumpToSection('bom');
                    }}
                  >
                    <div>
                      <strong>{p.name}</strong>
                      <span className="cell-sub mono">{p.sku} · Product</span>
                    </div>
                    <span className="badge badge-neutral">BOM</span>
                  </button>
                ))}

                {searchResults.purchaseOrders?.map((p) => (
                  <button
                    key={`po-${p.id}`}
                    type="button"
                    className="search-result-btn"
                    onClick={() => {
                      jumpToSection('procurement');
                    }}
                  >
                    <div>
                      <strong className="mono">{p.poNumber}</strong>
                      <span className="cell-sub">Purchase Order · {p.status}</span>
                    </div>
                    <span className="badge badge-warning">PO</span>
                  </button>
                ))}

                {searchResults.rawMaterials?.map((m) => (
                  <button
                    key={`mat-${m.id}`}
                    type="button"
                    className="search-result-btn"
                    onClick={() => {
                      jumpToSection('procurement');
                    }}
                  >
                    <div>
                      <strong>{m.name}</strong>
                      <span className="cell-sub mono">{m.sku} · Raw Material</span>
                    </div>
                    <span className="badge badge-neutral">Stock</span>
                  </button>
                ))}

                {searchResults.productionBatches?.map((b) => (
                  <button
                    key={`bat-${b.id}`}
                    type="button"
                    className="search-result-btn"
                    onClick={() => {
                      jumpToSection('production');
                    }}
                  >
                    <div>
                      <strong className="mono">{b.batchNumber}</strong>
                      <span className="cell-sub">Production Batch · {b.status}</span>
                    </div>
                    <span className="badge badge-success">Batch</span>
                  </button>
                ))}

                {searchResults.artisans?.map((a) => (
                  <button
                    key={`art-${a.id}`}
                    type="button"
                    className="search-result-btn"
                    onClick={() => {
                      jumpToSection('artisans');
                    }}
                  >
                    <div>
                      <strong>{a.fullName}</strong>
                      <span className="cell-sub mono">{a.artisanCode} · Craftsperson</span>
                    </div>
                    <span className="badge badge-neutral">Artisan</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                jumpToSection('assistant');
              }}
              title="Open Kottravai AI Copilot"
            >
              <IconSparkles size={14} color="var(--brand)" /> Ask AI
            </button>

            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="btn-icon notif-trigger"
                aria-label="Open operational alerts and inbox"
                onClick={() => {
                  setAlertsOpen((prev) => !prev);
                  setSearchOpen(false);
                }}
              >
                <IconBell size={17} />
                {alertCount > 0 && <span className="notif-count-dot">{alertCount}</span>}
              </button>

              {alertsOpen && (
                <div className="popover-card" role="region" aria-label="Operational Alerts">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '0.75rem',
                    }}
                  >
                    <strong style={{ fontSize: '0.92rem' }}>Action Alerts &amp; Inbox</strong>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      {notifications.some((n) => !n.isRead) && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            void handleMarkAllRead();
                          }}
                        >
                          Mark all read
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          setAlertsOpen(false);
                        }}
                      >
                        Close
                      </button>
                    </div>
                  </div>

                  {alerts.length > 0 && (
                    <div style={{ marginBottom: '0.85rem' }}>
                      <span className="ai-meta-label">Pending Queue Actions</span>
                      {alerts.map((a) => (
                        <button
                          key={a.kind}
                          type="button"
                          className="search-result-btn"
                          onClick={() => {
                            jumpToSection(mapAlertSection(a.kind));
                          }}
                        >
                          <span style={{ fontSize: '0.85rem' }}>{a.label}</span>
                          <span className="badge badge-warning">{a.count}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  <span className="ai-meta-label">Personal Notifications</span>
                  {notifications.length === 0 ? (
                    <p className="muted" style={{ margin: '0.25rem 0', fontSize: '0.84rem' }}>
                      All caught up — no unread notifications.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      {notifications.slice(0, 8).map((n) => (
                        <div
                          key={n.id}
                          style={{
                            padding: '0.6rem 0.7rem',
                            borderRadius: 10,
                            background: n.isRead ? '#faf8f4' : 'var(--brand-light)',
                            border: '1px solid var(--border)',
                            fontSize: '0.82rem',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '0.5rem',
                            }}
                          >
                            <strong>{n.title}</strong>
                            {!n.isRead && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                style={{ padding: '0.15rem 0.45rem', fontSize: '0.7rem' }}
                                onClick={() => {
                                  void handleMarkRead(n.id);
                                }}
                              >
                                Read
                              </button>
                            )}
                          </div>
                          <p className="muted" style={{ margin: '0.2rem 0 0' }}>
                            {n.message}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="user-pill">
              <div className="user-avatar" aria-hidden="true">
                {initialsOf(user?.fullName ?? 'Kottravai')}
              </div>
              <div className="user-pill-text">
                <strong>{user?.fullName ?? 'User'}</strong>
                <span>{user?.roleCode ?? 'ROLE'}</span>
              </div>
            </div>

            <button
              type="button"
              className="btn-icon"
              title="Sign out"
              aria-label="Sign out"
              onClick={() => {
                void logout();
              }}
            >
              <IconLogOut size={16} />
            </button>
          </div>
        </header>

        <main className="main">{children}</main>

        <footer className="app-footer">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <IconShield size={14} color="var(--emerald)" /> Kottravai Enterprise ERP ·{' '}
            {user?.clusterId ? 'Cluster-Isolated Workspace' : 'Central Multi-Cluster Workspace'}
          </span>
          <span>Read-Only AI Grounded in PostgreSQL · Zero Simulated Operational Data</span>
        </footer>
      </div>
    </div>
  );
}
