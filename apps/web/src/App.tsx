import { useCallback, useEffect, useState } from 'react';
import { AuthProvider } from './auth/AuthContext.tsx';
import { useAuth } from './auth/auth-context.ts';
import { NAV_ITEMS, type NavSection } from './components/layout/navConfig.ts';
import { ErrorBoundary } from './components/ui/ErrorBoundary.tsx';
import { ToastProvider } from './components/ui/ToastProvider.tsx';
import { I18nProvider } from './i18n/I18nContext.tsx';
import { AppShell } from './layout/AppShell.tsx';
import { ArtisansPaymentsPage } from './pages/ArtisansPaymentsPage.tsx';
import { AssistantPage } from './pages/AssistantPage.tsx';
import { BomPage } from './pages/BomPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { LandingPage } from './pages/LandingPage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { OrdersPage } from './pages/OrdersPage.tsx';
import { OrgPage } from './pages/OrgPage.tsx';
import { ProcurementInventoryPage } from './pages/ProcurementInventoryPage.tsx';
import { ProductionPage } from './pages/ProductionPage.tsx';
import { QualityPage } from './pages/QualityPage.tsx';
import { ThemeProvider } from './theme/ThemeContext.tsx';

const VALID_SECTIONS = new Set<NavSection>(NAV_ITEMS.map((item) => item.id));

function parsePathname(pathname: string): { isLogin: boolean; section: NavSection } {
  const clean = pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (clean === 'login') {
    return { isLogin: true, section: 'dashboard' };
  }
  if (VALID_SECTIONS.has(clean as NavSection)) {
    return { isLogin: false, section: clean as NavSection };
  }
  return { isLogin: false, section: 'dashboard' };
}

function AuthenticatedApp() {
  const { isAuthenticated } = useAuth();
  const [route, setRoute] = useState(() => parsePathname(window.location.pathname));
  const [aiInitialPrompt, setAiInitialPrompt] = useState<string | null>(null);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parsePathname(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigatePath = useCallback((path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState(null, '', path);
    }
    setRoute(parsePathname(path));
  }, []);

  if (!isAuthenticated) {
    if (!route.isLogin) {
      return (
        <LandingPage
          onNavigateLogin={() => {
            navigatePath('/login');
          }}
        />
      );
    }
    return (
      <LoginPage
        onBack={() => {
          navigatePath('/');
        }}
      />
    );
  }

  function handleAskAi(prompt: string): void {
    setAiInitialPrompt(prompt);
    navigatePath('/assistant');
  }

  return (
    <AppShell
      active={route.section}
      onNavigate={(next) => {
        if (next !== 'assistant') {
          setAiInitialPrompt(null);
        }
        navigatePath(`/${next}`);
      }}
    >
      <ErrorBoundary key={route.section}>
        {route.section === 'dashboard' && (
          <DashboardPage
            onNavigate={(next) => navigatePath(`/${next}`)}
            onAskAi={handleAskAi}
          />
        )}
        {route.section === 'orders' && <OrdersPage />}
        {route.section === 'procurement' && <ProcurementInventoryPage />}
        {route.section === 'production' && <ProductionPage />}
        {route.section === 'bom' && <BomPage />}
        {route.section === 'quality' && <QualityPage />}
        {route.section === 'artisans' && <ArtisansPaymentsPage />}
        {route.section === 'org' && <OrgPage />}
        {route.section === 'assistant' && <AssistantPage initialPrompt={aiInitialPrompt} />}
      </ErrorBoundary>
    </AppShell>
  );
}

export function App() {
  return (
    <ErrorBoundary fallbackTitle="Application Error">
      <ThemeProvider>
        <I18nProvider>
          <ToastProvider>
            <AuthProvider>
              <AuthenticatedApp />
            </AuthProvider>
          </ToastProvider>
        </I18nProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
