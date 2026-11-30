import React, { useState } from 'react';
import {
  LayoutDashboard,
  ArrowLeftRight,
  PieChart,
  Sparkles,
  Target,
  ShieldCheck,
  TrendingUp,
  CreditCard,
  Calculator,
  CalendarDays,
  BarChart3,
  Bot,
  Settings,
  Sun,
  Moon,
  Plus,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  LogOut,
  Globe,
} from 'lucide-react';
import { NavigationModule } from '@/types/finance';
import { useFinance } from '@/context/FinanceContext';
import { formatMonthLabel, shiftMonthKey, currentMonthKey } from '@/lib/date';
import { Button, cn } from '@/components/ui/Primitives';

interface NavItem {
  id: NavigationModule;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Início', icon: LayoutDashboard },
  { id: 'transactions', label: 'Receitas e despesas', shortLabel: 'Extrato', icon: ArrowLeftRight },
  { id: 'budgets', label: 'Orçamentos', shortLabel: 'Orçamento', icon: PieChart },
  { id: 'savings', label: 'Economize Mais', shortLabel: 'Economize', icon: Sparkles, badge: 'IA' },
  { id: 'goals', label: 'Metas financeiras', shortLabel: 'Metas', icon: Target },
  { id: 'emergency', label: 'Reserva de emergência', shortLabel: 'Reserva', icon: ShieldCheck },
  { id: 'investments', label: 'Investimentos', shortLabel: 'Carteira', icon: TrendingUp },
  { id: 'cards', label: 'Cartões e parcelas', shortLabel: 'Cartões', icon: CreditCard },
  { id: 'simulators', label: 'Simuladores', shortLabel: 'Simular', icon: Calculator },
  { id: 'calendar', label: 'Calendário', shortLabel: 'Agenda', icon: CalendarDays },
  { id: 'reports', label: 'Relatórios', shortLabel: 'Relatórios', icon: BarChart3 },
  { id: 'assistant', label: 'Assistente financeiro', shortLabel: 'Assistente', icon: Bot },
  { id: 'settings', label: 'Configurações', shortLabel: 'Config.', icon: Settings },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    data,
    activeModule,
    setActiveModule,
    activeMonth,
    setActiveMonth,
    setQuickTransactionOpen,
    toggleTheme,
    navigate,
    logout,
  } = useFinance();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  if (!data) return null;

  const activeNav = NAV_ITEMS.find((n) => n.id === activeModule) || NAV_ITEMS[0];
  const isDark = data.profile.theme === 'dark';

  const handleSelectNav = (id: NavigationModule) => {
    setActiveModule(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-[#090e1a] dark:text-slate-100">
      {/* Sidebar Desktop */}
      <aside
        className={cn(
          'sticky top-0 hidden h-screen shrink-0 flex-col border-r border-slate-200/80 bg-white transition-all duration-200 dark:border-slate-800/80 dark:bg-slate-900/95 lg:flex',
          sidebarCollapsed ? 'w-20' : 'w-64'
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200/80 px-4 dark:border-slate-800/80">
          <button
            type="button"
            onClick={() => handleSelectNav('dashboard')}
            className="flex cursor-pointer items-center gap-2.5 overflow-hidden text-left"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-blue-600 text-white shadow-sm">
              <TrendingUp className="h-5 w-5" />
            </div>
            {!sidebarCollapsed && (
              <div className="truncate">
                <div className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                  FinanSmart
                </div>
                <div className="text-[10px] font-medium text-slate-400">
                  Gestão Pessoal Inteligente
                </div>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expandir menu' : 'Recolher menu'}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Menu principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={cn(
                  'group flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all',
                  active
                    ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/20'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white',
                  sidebarCollapsed && 'justify-center px-0'
                )}
              >
                <Icon
                  className={cn(
                    'h-[18px] w-[18px] shrink-0',
                    active
                      ? 'text-white'
                      : 'text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200'
                  )}
                />
                {!sidebarCollapsed && (
                  <>
                    <span className="flex-1 truncate text-left">{item.label}</span>
                    {item.badge && (
                      <span
                        className={cn(
                          'rounded-full px-1.5 py-0.5 text-[10px] font-bold',
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                        )}
                      >
                        {item.badge}
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200/80 p-3 dark:border-slate-800/80">
          <div
            className={cn(
              'flex items-center gap-2.5 rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60',
              sidebarCollapsed && 'justify-center p-2'
            )}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600/15 text-xs font-bold text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
              {data.profile.name.slice(0, 2).toUpperCase()}
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {data.profile.name}
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {data.profile.email}
                </p>
              </div>
            )}
            {!sidebarCollapsed && (
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => navigate('/sobre')}
                  title="Ver página institucional"
                  className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-blue-600 dark:hover:bg-slate-700"
                >
                  <Globe className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={logout}
                  title="Sair da conta"
                  className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-red-600 dark:hover:bg-slate-700"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Drawer Mobile */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-slate-950/60 backdrop-blur-xs lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="flex h-full w-72 flex-col bg-white shadow-2xl dark:bg-slate-900">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-blue-600 text-white">
                  <TrendingUp className="h-5 w-5" />
                </div>
                <span className="font-display text-lg font-extrabold">FinanSmart</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Fechar menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium',
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="flex-1 text-left">{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-slate-200 p-4 dark:border-slate-800">
              <Button variant="outline" className="w-full" onClick={logout}>
                <LogOut className="h-4 w-4" />
                Sair da conta
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Área Principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header Superior */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/90 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
              aria-label="Abrir menu de navegação"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white sm:text-xl">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Seletor de Mês Global */}
            <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setActiveMonth(shiftMonthKey(activeMonth, -1))}
                className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-900 dark:hover:bg-slate-700 dark:hover:text-white"
                aria-label="Mês anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setActiveMonth(currentMonthKey())}
                title="Voltar para o mês atual"
                className="cursor-pointer px-2 text-xs font-semibold whitespace-nowrap text-slate-700 dark:text-slate-200 sm:px-3 sm:text-sm"
              >
                <span className="sm:hidden">{formatMonthLabel(activeMonth, true)}</span>
                <span className="hidden sm:inline">{formatMonthLabel(activeMonth)}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveMonth(shiftMonthKey(activeMonth, 1))}
                className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-900 dark:hover:bg-slate-700 dark:hover:text-white"
                aria-label="Próximo mês"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <Button
              size="sm"
              onClick={() => setQuickTransactionOpen(true)}
              className="hidden sm:inline-flex"
            >
              <Plus className="h-4 w-4" />
              Novo lançamento
            </Button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Ativar tema claro' : 'Ativar tema escuro'}
              className="cursor-pointer rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-400 dark:hover:bg-slate-700"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Conteúdo da Página */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 pb-24 sm:px-6 lg:pb-8">
          <div className="animate-fade-in">{children}</div>
        </main>

        {/* Barra Inferior Mobile */}
        <nav
          className="fixed right-0 bottom-0 left-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white/95 px-2 py-2 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 lg:hidden"
          aria-label="Navegação rápida móvel"
        >
          {(['dashboard', 'transactions', 'savings', 'goals'] as NavigationModule[]).map((id) => {
            const item = NAV_ITEMS.find((n) => n.id === id)!;
            const Icon = item.icon;
            const active = activeModule === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectNav(id)}
                className={cn(
                  'flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[11px] font-medium',
                  active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
                )}
              >
                <Icon className="h-5 w-5" />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setQuickTransactionOpen(true)}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-600 text-white shadow-md"
            aria-label="Novo lançamento"
          >
            <Plus className="h-5 w-5" />
          </button>
        </nav>
      </div>
    </div>
  );
};
