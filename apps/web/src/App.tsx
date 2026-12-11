import { useState } from 'react';
import { AuthProvider } from './auth/AuthContext.tsx';
import { useAuth } from './auth/auth-context.ts';
import type { NavSection } from './components/layout/navConfig.ts';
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

function AuthenticatedApp() {
  const { isAuthenticated } = useAuth();
  const [showLogin, setShowLogin] = useState(false);
  const [section, setSection] = useState<NavSection>('dashboard');
  const [aiInitialPrompt, setAiInitialPrompt] = useState<string | null>(null);

  if (!isAuthenticated) {
    if (!showLogin) {
      return (
        <LandingPage
          onNavigateLogin={() => {
            setShowLogin(true);
          }}
        />
      );
    }
    return (
      <LoginPage
        onBack={() => {
          setShowLogin(false);
        }}
      />
    );
  }

  function handleAskAi(prompt: string): void {
    setAiInitialPrompt(prompt);
    setSection('assistant');
  }

  return (
    <AppShell
      active={section}
      onNavigate={(next) => {
        if (next !== 'assistant') {
          setAiInitialPrompt(null);
        }
        setSection(next);
      }}
    >
      {section === 'dashboard' && <DashboardPage onNavigate={setSection} onAskAi={handleAskAi} />}
      {section === 'orders' && <OrdersPage />}
      {section === 'procurement' && <ProcurementInventoryPage />}
      {section === 'production' && <ProductionPage />}
      {section === 'bom' && <BomPage />}
      {section === 'quality' && <QualityPage />}
      {section === 'artisans' && <ArtisansPaymentsPage />}
      {section === 'org' && <OrgPage />}
      {section === 'assistant' && <AssistantPage initialPrompt={aiInitialPrompt} />}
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
