import React from 'react';
import { FinanceProvider, useFinance } from '@/context/FinanceContext';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { OnboardingModal } from '@/components/onboarding/OnboardingModal';
import { AppShell } from '@/components/layout/AppShell';
import { ToastContainer } from '@/components/ui/ToastContainer';
import { TransactionModal } from '@/components/transactions/TransactionModal';

import { LandingPage } from '@/pages/LandingPage';
import { LegalPlaceholderPage } from '@/pages/LegalPlaceholderPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { TransactionsPage } from '@/pages/TransactionsPage';
import { BudgetsPage } from '@/pages/BudgetsPage';
import { SavingsPage } from '@/pages/SavingsPage';
import { GoalsPage } from '@/pages/GoalsPage';
import { EmergencyReservePage } from '@/pages/EmergencyReservePage';
import { InvestmentsPage } from '@/pages/InvestmentsPage';
import { CardsPage } from '@/pages/CardsPage';
import { SimulatorsPage } from '@/pages/SimulatorsPage';
import { CalendarPage } from '@/pages/CalendarPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { AssistantPage } from '@/pages/AssistantPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { isLegalPath, isPrivatePath } from '@/lib/router';

const AppRouter: React.FC = () => {
  const {
    user,
    data,
    isLoading,
    pathname,
    recoveryToken,
    activeModule,
    quickTransactionOpen,
    setQuickTransactionOpen,
  } = useFinance();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <p className="text-sm font-medium text-slate-500">Carregando FinanSmart...</p>
        </div>
      </div>
    );
  }

  // Fluxo de redefinição de senha vindo do e-mail do Supabase Auth
  if (pathname === '/recuperar-senha' && (!user || recoveryToken)) {
    return (
      <>
        <AuthScreen initialMode="recover" />
        <ToastContainer />
      </>
    );
  }

  // Páginas jurídicas reservadas (públicas para qualquer usuário)
  const legalDoc = isLegalPath(pathname);
  if (legalDoc) {
    return (
      <>
        <LegalPlaceholderPage docType={legalDoc} />
        <ToastContainer />
      </>
    );
  }

  // Landing Page explícita (/sobre ou /landing) acessível inclusive para usuários autenticados
  if (pathname === '/sobre' || pathname === '/landing') {
    return (
      <>
        <LandingPage />
        <ToastContainer />
      </>
    );
  }

  // Usuário NÃO autenticado
  if (!user || !data) {
    if (pathname === '/login' || isPrivatePath(pathname)) {
      return (
        <>
          <AuthScreen initialMode="login" />
          <ToastContainer />
        </>
      );
    }
    if (pathname === '/cadastro') {
      return (
        <>
          <AuthScreen initialMode="register" />
          <ToastContainer />
        </>
      );
    }
    return (
      <>
        <LandingPage />
        <ToastContainer />
      </>
    );
  }

  // Usuário AUTENTICADO -> Dashboard e módulos privados
  const renderPrivatePage = () => {
    switch (activeModule) {
      case 'dashboard':
        return <DashboardPage />;
      case 'transactions':
        return <TransactionsPage />;
      case 'budgets':
        return <BudgetsPage />;
      case 'savings':
        return <SavingsPage />;
      case 'goals':
        return <GoalsPage />;
      case 'emergency':
        return <EmergencyReservePage />;
      case 'investments':
        return <InvestmentsPage />;
      case 'cards':
        return <CardsPage />;
      case 'simulators':
        return <SimulatorsPage />;
      case 'calendar':
        return <CalendarPage />;
      case 'reports':
        return <ReportsPage />;
      case 'assistant':
        return <AssistantPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <>
      <AppShell>{renderPrivatePage()}</AppShell>
      <OnboardingModal />
      <TransactionModal
        open={quickTransactionOpen}
        onClose={() => setQuickTransactionOpen(false)}
      />
      <ToastContainer />
    </>
  );
};

export function App() {
  return (
    <ErrorBoundary>
      <FinanceProvider>
        <AppRouter />
      </FinanceProvider>
    </ErrorBoundary>
  );
}

export default App;
