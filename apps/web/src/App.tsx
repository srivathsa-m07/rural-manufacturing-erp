import { useState } from 'react';
import { AuthProvider } from './auth/AuthContext.tsx';
import { useAuth } from './auth/auth-context.ts';
import { AppShell, type NavSection } from './layout/AppShell.tsx';
import { ArtisansPaymentsPage } from './pages/ArtisansPaymentsPage.tsx';
import { AssistantPage } from './pages/AssistantPage.tsx';
import { BomPage } from './pages/BomPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { OrdersPage } from './pages/OrdersPage.tsx';
import { OrgPage } from './pages/OrgPage.tsx';
import { ProcurementInventoryPage } from './pages/ProcurementInventoryPage.tsx';
import { ProductionPage } from './pages/ProductionPage.tsx';
import { QualityPage } from './pages/QualityPage.tsx';

function AuthenticatedApp() {
  const { isAuthenticated } = useAuth();
  const [section, setSection] = useState<NavSection>('dashboard');

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  return (
    <AppShell activeSection={section} onNavigate={setSection}>
      {section === 'dashboard' && <DashboardPage />}
      {section === 'orders' && <OrdersPage />}
      {section === 'procurement' && <ProcurementInventoryPage />}
      {section === 'production' && <ProductionPage />}
      {section === 'quality' && <QualityPage />}
      {section === 'artisans' && <ArtisansPaymentsPage />}
      {section === 'bom' && <BomPage />}
      {section === 'org' && <OrgPage />}
      {section === 'assistant' && <AssistantPage />}
    </AppShell>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AuthenticatedApp />
    </AuthProvider>
  );
}
