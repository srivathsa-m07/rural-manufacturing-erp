import { useState } from 'react';
import { AuthProvider } from './auth/AuthContext.tsx';
import { useAuth } from './auth/auth-context.ts';
import { AppShell, type NavSection } from './layout/AppShell.tsx';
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
  const [authView, setAuthView] = useState<'landing' | 'login'>('landing');
  const [section, setSection] = useState<NavSection>('dashboard');
  const [aiPromptDraft, setAiPromptDraft] = useState<string | null>(null);

  if (!isAuthenticated) {
    if (authView === 'login') {
      return (
        <LoginPage
          onBackToLanding={() => {
            setAuthView('landing');
          }}
        />
      );
    }
    return (
      <LandingPage
        onOpenSignIn={() => {
          setAuthView('login');
        }}
      />
    );
  }

  function handleNavigate(nextSection: NavSection): void {
    if (nextSection !== 'assistant') {
      setAiPromptDraft(null);
    }
    setSection(nextSection);
  }

  function handleAskAi(prompt: string): void {
    setAiPromptDraft(prompt);
    setSection('assistant');
  }

  return (
    <AppShell activeSection={section} onNavigate={handleNavigate}>
      {section === 'dashboard' && (
        <DashboardPage onNavigate={handleNavigate} onAskAi={handleAskAi} />
      )}
      {section === 'orders' && <OrdersPage onAskAi={handleAskAi} />}
      {section === 'procurement' && <ProcurementInventoryPage onAskAi={handleAskAi} />}
      {section === 'production' && <ProductionPage />}
      {section === 'quality' && <QualityPage />}
      {section === 'artisans' && <ArtisansPaymentsPage />}
      {section === 'bom' && <BomPage onNavigate={handleNavigate} />}
      {section === 'org' && <OrgPage />}
      {section === 'assistant' && <AssistantPage initialPrompt={aiPromptDraft} />}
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
