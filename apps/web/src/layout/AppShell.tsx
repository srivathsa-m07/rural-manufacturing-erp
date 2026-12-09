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
  requiredPermission?: string;
}

const NAV_ITEMS: readonly NavItem[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'orders', label: 'Orders & Customers', requiredPermission: 'orders:read' },
  { id: 'procurement', label: 'Procurement & Stock', requiredPermission: 'procurement:read' },
  { id: 'production', label: 'Production', requiredPermission: 'production:read' },
  { id: 'bom', label: 'BOM & Planning', requiredPermission: 'production:read' },
  { id: 'quality', label: 'Quality Control', requiredPermission: 'quality:read' },
  { id: 'artisans', label: 'Artisans & Payments', requiredPermission: 'artisans:read' },
  { id: 'org', label: 'Clusters & Org' },
  { id: 'assistant', label: 'AI Assistant' },
];

interface NotificationSummary {
  totalAlerts: number;
}

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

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
  const [alertCount, setAlertCount] = useState<number>(0);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  async function toggleInbox(): Promise<void> {
    const next = !inboxOpen;
    setInboxOpen(next);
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
      setAlertCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  }
  const [searchQuery, setSearchQuery] = useState('');
  const [searchStatus, setSearchStatus] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadAlerts(): Promise<void> {
      try {
        const res = await apiRequest<NotificationSummary>('/api/v1/notifications/summary');
        if (!cancelled) setAlertCount(res.data.totalAlerts);
      } catch {
        // Ignore transient alert fetch failures
      }
    }
    void loadAlerts();
    return () => {
      cancelled = true;
    };
  }, [activeSection]);

  async function handleSearch(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    try {
      const res = await apiRequest<Record<string, unknown[]>>(
        `/api/v1/search?q=${encodeURIComponent(searchQuery.trim())}`,
      );
      const total = Object.values(res.data).reduce((sum, arr) => sum + arr.length, 0);
      setSearchStatus(`Found ${String(total)} matching record(s)`);
    } catch {
      setSearchStatus('Search unavailable');
    }
  }

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.requiredPermission || hasPermission(item.requiredPermission),
  );

  return (
    <div className="erp-layout">
      <aside className="erp-sidebar" aria-label="Primary Navigation">
        <div className="erp-brand">
          <strong>Kottravai ERP</strong>
          <span>Rural Manufacturing (CS-05)</span>
        </div>
        <nav className="erp-nav">
          {visibleItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={activeSection === item.id ? 'active' : ''}
              onClick={() => {
                onNavigate(item.id);
              }}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </aside>

      <div className="erp-main">
        <header className="erp-topbar">
          <div>
            <strong>{visibleItems.find((i) => i.id === activeSection)?.label ?? 'ERP'}</strong>
          </div>
          <form
            onSubmit={(e) => {
              void handleSearch(e);
            }}
            style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}
          >
            <input
              type="search"
              aria-label="Global search"
              placeholder="Search ERP..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
              }}
            />
            <button type="submit" className="btn btn-secondary">
              Search
            </button>
            {searchStatus && <span style={{ fontSize: '0.8rem' }}>{searchStatus}</span>}
          </form>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="btn btn-secondary"
                title="Pending operational alerts"
                onClick={() => {
                  void toggleInbox();
                }}
              >
                Alerts: {alertCount}
              </button>
              {inboxOpen && (
                <div
                  className="card"
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: '2.75rem',
                    width: '320px',
                    maxHeight: '360px',
                    overflowY: 'auto',
                    zIndex: 50,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '0.5rem',
                    }}
                  >
                    <strong>Notifications</strong>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        setInboxOpen(false);
                      }}
                    >
                      Close
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p style={{ margin: 0, fontSize: '0.875rem' }}>No notifications.</p>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        style={{
                          padding: '0.5rem 0',
                          borderBottom: '1px solid #E5DDD5',
                          opacity: n.isRead ? 0.65 : 1,
                        }}
                      >
                        <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{n.title}</div>
                        <div style={{ fontSize: '0.8rem', marginBottom: '0.25rem' }}>
                          {n.message}
                        </div>
                        {!n.isRead && (
                          <button
                            type="button"
                            className="btn btn-secondary"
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
            <span>
              {user?.fullName} ({user?.roleCode})
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                void logout();
              }}
            >
              Sign out
            </button>
          </div>
        </header>
        <main className="erp-content">{children}</main>
      </div>
    </div>
  );
}
