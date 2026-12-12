import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { apiRequest } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { NAV_ITEMS, type NavSection } from '../components/layout/navConfig.ts';
import { CommandPalette } from '../components/ui/CommandPalette.tsx';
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
  IconSparkles,
  IconX,
} from '../components/ui/Icons.tsx';
import { useI18n } from '../i18n/I18nContext.tsx';
import { useTheme } from '../theme/ThemeContext.tsx';

interface SearchResults {
  customers?: Array<{ id: string; code: string; name: string }>;
  products?: Array<{ id: string; sku: string; name: string }>;
  salesOrders?: Array<{ id: string; orderNumber: string; status: string }>;
  purchaseOrders?: Array<{ id: string; poNumber: string; status: string }>;
  productionBatches?: Array<{ id: string; batchNumber: string; status: string }>;
  artisans?: Array<{ id: string; artisanCode: string; fullName: string }>;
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
  const { theme, toggleTheme } = useTheme();
  const { locale, toggleLocale, t } = useI18n();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.permission || hasPermission(item.permission),
  );
  const currentNav = visibleItems.find((item) => item.id === active) ?? visibleItems[0];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdkOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSearch = useCallback(
    async (e: SyntheticEvent) => {
      e.preventDefault();
      const q = query.trim();
      if (!q) return;
      setSearching(true);
      setSearchOpen(true);
      try {
        const res = await apiRequest<SearchResults>(`/search?q=${encodeURIComponent(q)}`);
        setSearchResults(res.data);
      } catch {
        setSearchResults(null);
      } finally {
        setSearching(false);
      }
    },
    [query],
  );

  return (
    <div className="ns-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Top Horizontal Pill Navigation */}
      <header className="ns-topbar">
        <div className="ns-topbar-left">
          <button
            type="button"
            className="ns-circle-btn ns-mobile-only"
            aria-label="Open navigation menu"
            onClick={() => setMobileMenuOpen(true)}
          >
            <IconMenu size={18} />
          </button>
          <button
            type="button"
            className="ns-brand-btn"
            onClick={() => onNavigate('dashboard')}
          >
            <BrandMark size={28} />
            <span className="ns-brand-text">
              <strong>Kottravai</strong>
              <span>ENTERPRISE</span>
            </span>
          </button>
        </div>

        <nav className="ns-pill-nav" aria-label="Primary Navigation">
          {visibleItems
            .filter((item) => item.id !== 'org')
            .map((item) => {
              const isActive = item.id === active;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`ns-pill-item ${isActive ? 'is-active' : ''}`}
                  onClick={() => onNavigate(item.id)}
                >
                  {t(`nav.${item.id}`, item.label)}
                </button>
              );
            })}
        </nav>

        <div className="ns-topbar-right">
          <button
            type="button"
            className="ns-circle-btn"
            title="Command Palette (Ctrl+K)"
            aria-label="Open Command Palette"
            onClick={() => setCmdkOpen(true)}
          >
            <IconSearch size={16} />
          </button>

          <button
            type="button"
            className="ns-chip-btn"
            onClick={toggleLocale}
            title="Switch Language (English / Tamil)"
          >
            {locale === 'en' ? 'EN' : 'தமிழ்'}
          </button>

          <button
            type="button"
            className="ns-chip-btn"
            onClick={toggleTheme}
            title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
          >
            {theme === 'light' ? 'Dark' : 'Light'}
          </button>

          <button
            type="button"
            className="ns-circle-btn"
            aria-label="Notifications"
            onClick={() => setSearchOpen((prev) => !prev)}
          >
            <IconBell size={16} />
          </button>

          <div className="ns-avatar" title={user?.fullName ?? 'User'}>
            {initialsOf(user?.fullName ?? 'Kottravai')}
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="ns-mobile-overlay" onClick={() => setMobileMenuOpen(false)}>
          <aside className="ns-mobile-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="ns-mobile-drawer-head">
              <strong>Kottravai ERP</strong>
              <button
                type="button"
                className="ns-circle-btn"
                aria-label="Close menu"
                onClick={() => setMobileMenuOpen(false)}
              >
                <IconX size={16} />
              </button>
            </div>
            <div className="ns-mobile-drawer-list">
              {visibleItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`ns-mobile-nav-item ${item.id === active ? 'is-active' : ''}`}
                  onClick={() => {
                    onNavigate(item.id);
                    setMobileMenuOpen(false);
                  }}
                >
                  {renderNavIcon(item.id)}
                  <span>{t(`nav.${item.id}`, item.label)}</span>
                </button>
              ))}
            </div>
          </aside>
        </div>
      )}

      {/* Body: Slim Left Icon Rail + Main Canvas */}
      <div className="ns-body">
        <aside className="ns-icon-rail" aria-label="Quick Module Rail">
          <div className="ns-rail-group">
            {visibleItems
              .filter((item) => item.id !== 'org')
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`ns-rail-btn ${item.id === active ? 'is-active' : ''}`}
                  title={t(`nav.${item.id}`, item.label)}
                  aria-label={t(`nav.${item.id}`, item.label)}
                  onClick={() => onNavigate(item.id)}
                >
                  {renderNavIcon(item.id)}
                </button>
              ))}
          </div>

          <div className="ns-rail-group">
            {hasPermission('users.read') && (
              <button
                type="button"
                className={`ns-rail-btn ${active === 'org' ? 'is-active' : ''}`}
                title={t('nav.org', 'Organization')}
                aria-label="Organization"
                onClick={() => onNavigate('org')}
              >
                <IconOrg size={17} />
              </button>
            )}
            <button
              type="button"
              className="ns-rail-btn"
              title="Sign Out"
              aria-label="Sign Out"
              onClick={() => {
                void logout();
              }}
            >
              <IconLogOut size={17} />
            </button>
          </div>
        </aside>

        <main id="main-content" className="ns-main">
          <div className="ns-page-header">
            <div>
              <div className="ns-breadcrumb">
                Kottravai ERP / {currentNav?.group ?? 'Workspace'} /{' '}
                {currentNav ? t(`nav.${currentNav.id}`, currentNav.label) : 'Home'}
              </div>
              <h1 className="ns-page-title">
                {currentNav ? t(`nav.${currentNav.id}`, currentNav.label) : 'Workspace'}
              </h1>
            </div>

            <form className="ns-inline-search" onSubmit={(e) => void handleSearch(e)}>
              <IconSearch size={15} />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search orders, batches, artisans..."
              />
            </form>
          </div>

          {searchOpen && searchResults && (
            <div className="ns-search-popover">
              <div className="ns-search-popover-head">
                <strong>{searching ? 'Searching...' : 'Search Results'}</strong>
                <button
                  type="button"
                  className="ns-circle-btn"
                  onClick={() => setSearchOpen(false)}
                >
                  <IconX size={14} />
                </button>
              </div>
              <div className="ns-search-popover-body">
                {searchResults.salesOrders?.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    className="ns-search-hit"
                    onClick={() => {
                      onNavigate('orders');
                      setSearchOpen(false);
                    }}
                  >
                    <span>Order {o.orderNumber}</span>
                    <span className="muted">{o.status}</span>
                  </button>
                ))}
                {searchResults.productionBatches?.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className="ns-search-hit"
                    onClick={() => {
                      onNavigate('production');
                      setSearchOpen(false);
                    }}
                  >
                    <span>Batch {b.batchNumber}</span>
                    <span className="muted">{b.status}</span>
                  </button>
                ))}
                {searchResults.artisans?.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className="ns-search-hit"
                    onClick={() => {
                      onNavigate('artisans');
                      setSearchOpen(false);
                    }}
                  >
                    <span>
                      {a.fullName} ({a.artisanCode})
                    </span>
                    <span className="muted">Artisan</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="ns-content">{children}</div>
        </main>
      </div>

      {/* Floating Dark-Glass Command Dock (inspired by reference) */}
      <div className="ns-floating-dock" role="region" aria-label="Quick Command Dock">
        <button
          type="button"
          className="ns-dock-pill"
          onClick={() => onNavigate('dashboard')}
        >
          Dashboard
        </button>
        <button
          type="button"
          className="ns-dock-pill"
          onClick={() => onNavigate('orders')}
        >
          Orders
        </button>
        <button
          type="button"
          className="ns-dock-pill"
          onClick={() => onNavigate('production')}
        >
          Production
        </button>
        <button
          type="button"
          className="ns-dock-ai"
          onClick={() => onNavigate('assistant')}
        >
          <IconSparkles size={14} /> Ask Kottravai AI
        </button>
      </div>

      <CommandPalette open={cmdkOpen} onClose={() => setCmdkOpen(false)} onNavigate={onNavigate} />
    </div>
  );
}
