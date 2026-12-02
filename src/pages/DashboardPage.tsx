import React, { useMemo, useState } from 'react';
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  PiggyBank,
  Percent,
  Landmark,
  Briefcase,
  Sparkles,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  Info,
  Plus,
  CreditCard,
  Repeat,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  Legend,
  ReferenceLine,
} from 'recharts';
import { useFinance } from '@/context/FinanceContext';
import {
  generateDashboardInsights,
  getAvailableBalanceBreakdown,
  getCreditCardsOverview,
  getMonthMetrics,
  getMonthlyHistory,
  getNetWorthCents,
  getTotalInvestedCents,
  getTotalInvestmentsCurrentCents,
} from '@/lib/analytics';
import { formatBRL, formatPercent, fromCents, sumCents } from '@/lib/money';
import { formatDateBR, formatMonthLabel } from '@/lib/date';
import { CATEGORY_COLORS, PAYMENT_METHOD_LABELS, RECURRENCE_LABELS } from '@/types/finance';
import { Badge, Button, Card, EmptyState, Modal, StatCard } from '@/components/ui/Primitives';

const FALLBACK_COLORS = [
  '#3B82F6',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#8B5CF6',
  '#06B6D4',
  '#EC4899',
  '#6366F1',
];

export const DashboardPage: React.FC = () => {
  const { data, activeMonth, setActiveModule, setQuickTransactionOpen } = useFinance();
  const [expensesModalOpen, setExpensesModalOpen] = useState(false);
  const [expensesModalTab, setExpensesModalTab] = useState<'fixas' | 'todas'>('fixas');
  const [balanceModalOpen, setBalanceModalOpen] = useState(false);
  const [balanceModalTab, setBalanceModalTab] = useState<'todos' | 'entradas' | 'saidas'>('todos');

  const analytics = useMemo(() => {
    if (!data) return null;
    const monthMetrics = getMonthMetrics(data, activeMonth);
    const balanceBreakdown = getAvailableBalanceBreakdown(data);
    const cardsOverview = getCreditCardsOverview(data, [activeMonth]);
    const availableCents = balanceBreakdown.availableBalanceCents;
    const investedCents = getTotalInvestedCents(data);
    const investmentsCurrentCents = getTotalInvestmentsCurrentCents(data);
    const netWorthCents = getNetWorthCents(data);
    const history = getMonthlyHistory(data, activeMonth, 6);
    const insights = generateDashboardInsights(data, activeMonth);
    return {
      monthMetrics,
      balanceBreakdown,
      cardsOverview,
      availableCents,
      investedCents,
      investmentsCurrentCents,
      netWorthCents,
      history,
      insights,
    };
  }, [data, activeMonth]);

  if (!data || !analytics) return null;

  const {
    monthMetrics,
    balanceBreakdown,
    cardsOverview,
    availableCents,
    investedCents,
    investmentsCurrentCents,
    netWorthCents,
    history,
    insights,
  } = analytics;

  const chartHistory = history.map((h) => ({
    label: h.label,
    receitas: fromCents(h.incomeCents),
    despesas: fromCents(h.expenseCents),
    economia: fromCents(h.savedCents),
    patrimonio: fromCents(h.netWorthCents),
    saldo: fromCents(h.balanceCents),
  }));

  const pieData = monthMetrics.byCategory.map((c, idx) => ({
    name: c.category,
    value: fromCents(c.amountCents),
    cents: c.amountCents,
    sharePct: c.sharePct,
    color: CATEGORY_COLORS[c.category] || FALLBACK_COLORS[idx % FALLBACK_COLORS.length],
  }));

  const recentTx = [...data.transactions]
    .filter((t) => !t.isInvoicePayment)
    .sort((a, b) => {
      const createdCmp = (b.createdAt || '').localeCompare(a.createdAt || '');
      if (createdCmp !== 0) return createdCmp;
      return b.date.localeCompare(a.date);
    })
    .slice(0, 8);

  const tooltipStyle = {
    backgroundColor: data.profile.theme === 'dark' ? '#0f172a' : '#ffffff',
    borderColor: data.profile.theme === 'dark' ? '#334155' : '#e2e8f0',
    borderRadius: '12px',
    fontSize: '12px',
    color: data.profile.theme === 'dark' ? '#f8fafc' : '#0f172a',
  };

  const hasAnyData =
    data.transactions.length > 0 ||
    data.cardPurchases.length > 0 ||
    data.investments.length > 0 ||
    data.emergencyReserve.currentReserveCents > 0 ||
    data.profile.initialBalanceCents !== 0;

  const hasIncomeBase = monthMetrics.incomeCents > 0 || data.profile.monthlyIncomeCents > 0;
  const hasHistoryFlow = history.some((h) => h.incomeCents > 0 || h.expenseCents > 0);
  const hasPatrimonyData = history.some((h) => h.netWorthCents !== 0 || h.balanceCents !== 0);

  const fixedExpenseItems = monthMetrics.expenseItems
    .filter((item) => item.expenseType === 'fixa')
    .sort((a, b) => b.amountCents - a.amountCents);
  const fixedDirectItems = fixedExpenseItems.filter((item) => item.source === 'transaction');
  const fixedCardItems = fixedExpenseItems.filter((item) => item.source === 'card_installment');
  const fixedDirectTotalCents = sumCents(fixedDirectItems.map((i) => i.amountCents));
  const fixedCardTotalCents = sumCents(fixedCardItems.map((i) => i.amountCents));

  const allExpenseItemsSorted = [...monthMetrics.expenseItems].sort(
    (a, b) => b.amountCents - a.amountCents
  );
  const displayedExpenseItems =
    expensesModalTab === 'fixas' ? fixedExpenseItems : allExpenseItemsSorted;

  const openFixedExpensesModal = () => {
    setExpensesModalTab('fixas');
    setExpensesModalOpen(true);
  };

  const openBalanceModal = () => {
    setBalanceModalTab('todos');
    setBalanceModalOpen(true);
  };

  const allBalanceCashOutflows = [
    ...balanceBreakdown.directOutflowItems,
    ...balanceBreakdown.invoicePaymentItems,
  ].sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  const balanceMovements =
    balanceModalTab === 'entradas'
      ? balanceBreakdown.incomeItems
      : balanceModalTab === 'saidas'
      ? allBalanceCashOutflows
      : [...balanceBreakdown.incomeItems, ...allBalanceCashOutflows].sort((a, b) => {
          const dateCmp = b.date.localeCompare(a.date);
          if (dateCmp !== 0) return dateCmp;
          return (b.createdAt || '').localeCompare(a.createdAt || '');
        });

  return (
    <div className="space-y-6">
      {/* Saudação e Ações Rápidas */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Olá, {data.profile.name.split(' ')[0]}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Visão completa da sua saúde financeira em{' '}
            <strong className="text-slate-700 dark:text-slate-200">
              {formatMonthLabel(activeMonth)}
            </strong>
            .
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setActiveModule('savings')}>
            <Sparkles className="h-4 w-4 text-emerald-500" />
            Economize Mais
          </Button>
          <Button size="sm" onClick={() => setQuickTransactionOpen(true)}>
            <Plus className="h-4 w-4" />
            Adicionar movimentação
          </Button>
        </div>
      </div>

      {/* Estado Inicial Limpo para Contas Novas / Zeradas */}
      {!hasAnyData && (
        <Card className="border-blue-200/80 bg-gradient-to-r from-blue-50/80 via-white to-emerald-50/60 dark:border-blue-900/50 dark:from-blue-950/30 dark:via-slate-900 dark:to-emerald-950/20">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Seu controle financeiro começa aqui.
              </h3>
              <p className="max-w-xl text-sm text-slate-600 dark:text-slate-300">
                Cadastre sua primeira movimentação para visualizar sua situação financeira, gráficos
                automáticos e análises personalizadas.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => setQuickTransactionOpen(true)}>
                <Plus className="h-4 w-4" />
                Adicionar movimentação
              </Button>
              <Button variant="outline" onClick={() => setActiveModule('budgets')}>
                Criar orçamento
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* KPIs Principais (7 indicadores completos — R$ 0,00 ou '—' sem base válida) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Saldo Total Disponível"
          value={formatBRL(availableCents)}
          subtitle={hasAnyData ? 'Conta corrente + carteira' : 'Sem movimentações cadastradas'}
          actionHint="Ver cálculo →"
          onClick={openBalanceModal}
          icon={<Wallet className="h-5 w-5" />}
          tone={availableCents > 0 ? 'info' : availableCents < 0 ? 'negative' : 'default'}
        />
        <StatCard
          title={`Receitas (${formatMonthLabel(activeMonth, true)})`}
          value={formatBRL(monthMetrics.incomeCents)}
          subtitle={
            monthMetrics.incomeTransactions.length > 0
              ? `${monthMetrics.incomeTransactions.length} recebimento(s) no mês`
              : 'Nenhuma receita no mês'
          }
          icon={<TrendingUp className="h-5 w-5" />}
          tone={monthMetrics.incomeCents > 0 ? 'positive' : 'default'}
        />
        <StatCard
          title={`Despesas (${formatMonthLabel(activeMonth, true)})`}
          value={formatBRL(monthMetrics.expenseCents)}
          subtitle={
            monthMetrics.expenseCents > 0
              ? `Fixas: ${formatBRL(monthMetrics.fixedExpenseCents)}`
              : 'Nenhuma despesa no mês'
          }
          actionHint={monthMetrics.expenseCents > 0 ? 'Ver fixas →' : undefined}
          onClick={openFixedExpensesModal}
          icon={<TrendingDown className="h-5 w-5" />}
          tone={monthMetrics.expenseCents > 0 ? 'negative' : 'default'}
        />
        <StatCard
          title="Economizado no Mês"
          value={
            monthMetrics.savedCents === 0
              ? formatBRL(0)
              : formatBRL(monthMetrics.savedCents, { showSign: true })
          }
          subtitle={
            monthMetrics.incomeCents > 0
              ? `${formatPercent((monthMetrics.savedCents / monthMetrics.incomeCents) * 100)} da renda mensal`
              : 'Cadastre receitas e despesas'
          }
          icon={<PiggyBank className="h-5 w-5" />}
          tone={
            monthMetrics.savedCents > 0
              ? 'positive'
              : monthMetrics.savedCents < 0
              ? 'negative'
              : 'default'
          }
        />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <StatCard
          title="Renda Comprometida"
          value={hasIncomeBase ? formatPercent(monthMetrics.committedPct) : '—'}
          subtitle={
            !hasIncomeBase
              ? 'Cadastre sua renda para calcular'
              : monthMetrics.committedPct > 85
              ? 'Acima da faixa segura (ideal < 75%)'
              : monthMetrics.committedPct > 70
              ? 'Zona de atenção — revise variáveis'
              : 'Comprometimento saudável'
          }
          icon={<Percent className="h-5 w-5" />}
          tone={
            !hasIncomeBase
              ? 'default'
              : monthMetrics.committedPct > 85
              ? 'negative'
              : monthMetrics.committedPct > 70
              ? 'warning'
              : 'positive'
          }
        />
        <StatCard
          title="Patrimônio Acumulado"
          value={formatBRL(netWorthCents)}
          subtitle={
            data.emergencyReserve.currentReserveCents > 0
              ? `Inclui reserva (${formatBRL(data.emergencyReserve.currentReserveCents)})`
              : 'Saldo + reserva + investimentos'
          }
          icon={<Landmark className="h-5 w-5" />}
          tone={netWorthCents > 0 ? 'info' : 'default'}
        />
        <StatCard
          title="Total Investido"
          value={formatBRL(investmentsCurrentCents)}
          subtitle={
            data.investments.length > 0
              ? `Custo aplicado: ${formatBRL(investedCents)} (${data.investments.length} ativos)`
              : 'Nenhum investimento cadastrado'
          }
          icon={<Briefcase className="h-5 w-5" />}
          tone={investmentsCurrentCents > 0 ? 'positive' : 'default'}
        />
      </div>

      {/* Painel Separado de Cartões, Faturas e Pagamentos (não somado às despesas de consumo) */}
      {(data.creditCards.length > 0 || cardsOverview.periodInvoicePayments.length > 0) && (
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400">
                <CreditCard className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Cartões de Crédito e Faturas
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Faturas, limites e quitações exibidos separadamente das despesas de consumo (sem duplicidade).
                </p>
              </div>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setActiveModule('cards')}>
              Gerenciar cartões
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <p className="text-[11px] font-semibold text-slate-500">Faturas em Aberto</p>
              <p className="mt-1 tabular-nums text-base font-bold text-slate-900 dark:text-white">
                {formatBRL(cardsOverview.openInvoicesTotalCents)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {cardsOverview.openInvoices.length} fatura(s) pendente(s)
              </p>
            </div>

            <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-3 dark:border-amber-900/40 dark:bg-amber-950/20">
              <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                Próximas (7 dias)
              </p>
              <p className="mt-1 tabular-nums text-base font-bold text-amber-700 dark:text-amber-300">
                {data.profile.notifications.invoiceDueAlerts
                  ? formatBRL(cardsOverview.dueSoonTotalCents)
                  : 'Alertas off'}
              </p>
              <p className="mt-0.5 text-[11px] text-amber-700/80 dark:text-amber-300/80">
                {data.profile.notifications.invoiceDueAlerts
                  ? `${cardsOverview.dueSoonInvoices.length} vencendo em breve`
                  : 'Ative em Configurações'}
              </p>
            </div>

            <div className="rounded-xl border border-red-200/80 bg-red-50/60 p-3 dark:border-red-900/40 dark:bg-red-950/20">
              <p className="text-[11px] font-semibold text-red-700 dark:text-red-300">
                Faturas Atrasadas
              </p>
              <p className="mt-1 tabular-nums text-base font-bold text-red-600 dark:text-red-400">
                {formatBRL(cardsOverview.overdueTotalCents)}
              </p>
              <p className="mt-0.5 text-[11px] text-red-600/80 dark:text-red-300/80">
                {cardsOverview.overdueInvoices.length} vencida(s)
              </p>
            </div>

            <div className="rounded-xl border border-teal-200/80 bg-teal-50/60 p-3 dark:border-teal-900/40 dark:bg-teal-950/20">
              <p className="text-[11px] font-semibold text-teal-800 dark:text-teal-300">
                Pagas em {formatMonthLabel(activeMonth, true)}
              </p>
              <p className="mt-1 tabular-nums text-base font-bold text-teal-700 dark:text-teal-300">
                {formatBRL(cardsOverview.periodInvoicePaymentsTotalCents)}
              </p>
              <p className="mt-0.5 text-[11px] text-teal-700/80 dark:text-teal-300/80">
                Saída de caixa (não duplica)
              </p>
            </div>

            <div className="rounded-xl border border-violet-200/80 bg-violet-50/60 p-3 dark:border-violet-900/40 dark:bg-violet-950/20">
              <p className="text-[11px] font-semibold text-violet-800 dark:text-violet-300">
                Limite Disponível
              </p>
              <p className="mt-1 tabular-nums text-base font-bold text-violet-700 dark:text-violet-300">
                {formatBRL(cardsOverview.totalAvailableLimitCents)}
              </p>
              <p className="mt-0.5 tabular-nums text-[11px] text-violet-700/80 dark:text-violet-300/80">
                Uso: {formatBRL(cardsOverview.totalUsedLimitCents)} / {formatBRL(cardsOverview.totalLimitCents)}
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Resumo Inteligente (100% dados reais) */}
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Resumo Inteligente
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Análise automática gerada exclusivamente a partir dos seus registros reais
              </p>
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setActiveModule('assistant')}>
            Perguntar ao Assistente
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {insights.map((ins) => {
            const styles = {
              positive:
                'border-emerald-200/80 bg-emerald-50/60 dark:border-emerald-900/50 dark:bg-emerald-950/30',
              warning:
                'border-amber-200/80 bg-amber-50/60 dark:border-amber-900/50 dark:bg-amber-950/30',
              danger: 'border-red-200/80 bg-red-50/60 dark:border-red-900/50 dark:bg-red-950/30',
              info: 'border-blue-200/80 bg-blue-50/60 dark:border-blue-900/50 dark:bg-blue-950/30',
            }[ins.tone];

            const Icon =
              ins.tone === 'positive'
                ? CheckCircle2
                : ins.tone === 'info'
                ? Info
                : AlertTriangle;

            const iconColor = {
              positive: 'text-emerald-600 dark:text-emerald-400',
              warning: 'text-amber-600 dark:text-amber-400',
              danger: 'text-red-600 dark:text-red-400',
              info: 'text-blue-600 dark:text-blue-400',
            }[ins.tone];

            return (
              <div key={ins.id} className={`flex items-start gap-3 rounded-xl border p-3.5 ${styles}`}>
                <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconColor}`} />
                <div>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100">{ins.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {ins.message}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Linha 1 de Gráficos: Receitas x Despesas + Distribuição por Categoria */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Receitas x Despesas
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Comparativo dos últimos 6 meses
              </p>
            </div>
          </div>
          {!hasHistoryFlow ? (
            <EmptyState
              icon={<TrendingUp className="h-5 w-5" />}
              title="Sem histórico nos últimos 6 meses"
              description="Cadastre suas receitas e despesas para acompanhar a comparação mensal automaticamente."
              action={
                <Button size="sm" onClick={() => setQuickTransactionOpen(true)}>
                  <Plus className="h-4 w-4" />
                  Adicionar movimentação
                </Button>
              }
            />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartHistory} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.18} />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v) => `R$ ${Number(v).toLocaleString('pt-BR')}`}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value: number) => formatBRL(Math.round(value * 100))}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="receitas" name="Receitas" fill="#10B981" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="despesas" name="Despesas" fill="#EF4444" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card>
          <div className="mb-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Gastos por Categoria
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Distribuição em {formatMonthLabel(activeMonth)}
            </p>
          </div>

          {pieData.length === 0 ? (
            <EmptyState
              icon={<TrendingDown className="h-5 w-5" />}
              title="Sem despesas no mês"
              description="Cadastre suas despesas para visualizar a distribuição por categoria."
            />
          ) : (
            <div className="space-y-4">
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {pieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(value: number) => formatBRL(Math.round(value * 100))}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="max-h-36 space-y-2 overflow-y-auto pr-1">
                {pieData.map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                        {item.name}
                      </span>
                    </div>
                    <div className="ml-2 flex shrink-0 items-center gap-2 tabular-nums">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {formatBRL(item.cents)}
                      </span>
                      <span className="w-10 text-right text-slate-400">
                        {formatPercent(item.sharePct, 0)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Linha 2 de Gráficos: Evolução do Patrimônio & Saldo + Histórico de Economia Mensal */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <div className="mb-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Evolução do Patrimônio e Saldo
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Trajetória dos últimos 6 meses com base no seu fluxo real
            </p>
          </div>
          {!hasPatrimonyData ? (
            <EmptyState
              icon={<Landmark className="h-5 w-5" />}
              title="Evolução patrimonial indisponível ainda"
              description="Seu patrimônio será traçado aqui conforme você registrar movimentações, reserva ou investimentos."
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartHistory} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="patrimonioGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563EB" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#2563EB" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="saldoGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.18} />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v) => `R$ ${Number(v).toLocaleString('pt-BR')}`}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value: number) => formatBRL(Math.round(value * 100))}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Area
                    type="monotone"
                    dataKey="patrimonio"
                    name="Patrimônio Total"
                    stroke="#2563EB"
                    strokeWidth={2.5}
                    fill="url(#patrimonioGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="saldo"
                    name="Saldo em Conta"
                    stroke="#10B981"
                    strokeWidth={2}
                    fill="url(#saldoGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card>
          <div className="mb-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Histórico de Economia Mensal
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Saldo positivo (verde) ou déficit (vermelho) mês a mês
            </p>
          </div>
          {!hasHistoryFlow ? (
            <EmptyState
              icon={<PiggyBank className="h-5 w-5" />}
              title="Sem histórico de economia mensal"
              description="Quando você registrar receitas e despesas, exibiremos sua economia mensal aqui."
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartHistory} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.18} />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v) => `R$ ${Number(v).toLocaleString('pt-BR')}`}
                  />
                  <ReferenceLine y={0} stroke="#94a3b8" />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value: number) =>
                      formatBRL(Math.round(value * 100), { showSign: true })
                    }
                  />
                  <Bar dataKey="economia" name="Economia do mês" radius={[6, 6, 0, 0]}>
                    {chartHistory.map((entry) => (
                      <Cell
                        key={entry.label}
                        fill={entry.economia >= 0 ? '#10B981' : '#EF4444'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* Últimas Movimentações */}
      <Card>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Movimentações Recentes
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Últimos lançamentos registrados na sua conta
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setActiveModule('transactions')}>
            Ver extrato completo
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>

        {recentTx.length === 0 ? (
          <EmptyState
            icon={<Plus className="h-5 w-5" />}
            title="Nenhuma movimentação ainda"
            description="Comece lançando sua renda e principais despesas do mês para acompanhar tudo em tempo real."
            action={
              <Button size="sm" onClick={() => setQuickTransactionOpen(true)}>
                <Plus className="h-4 w-4" />
                Adicionar primeiro lançamento
              </Button>
            }
          />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {recentTx.map((tx) => (
              <div
                key={tx.id}
                className="flex items-center justify-between gap-3 py-3 text-sm"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                      {tx.description}
                    </p>
                    {tx.recurrence !== 'unica' && <Badge tone="info">Recorrente</Badge>}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tx.category} • {formatDateBR(tx.date)}
                  </p>
                </div>
                <span
                  className={`shrink-0 tabular-nums font-bold ${
                    tx.type === 'income'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {tx.type === 'income' ? '+' : '-'}
                  {formatBRL(tx.amountCents)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
      {/* Modal Detalhamento do Saldo Total Disponível */}
      <Modal
        open={balanceModalOpen}
        onClose={() => setBalanceModalOpen(false)}
        title="Composição do Saldo Total Disponível"
        subtitle="Veja exatamente quais lançamentos acumulados em conta corrente e carteira formam este saldo."
        maxWidth="lg"
      >
        <div className="space-y-4">
          {/* Equação do Saldo */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/50">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Saldo Inicial
              </p>
              <p className="mt-1 tabular-nums text-base font-bold text-slate-900 dark:text-white">
                {formatBRL(balanceBreakdown.initialBalanceCents)}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                + Receitas ({balanceBreakdown.incomeItems.length})
              </p>
              <p className="mt-1 tabular-nums text-base font-bold text-emerald-600 dark:text-emerald-400">
                +{formatBRL(balanceBreakdown.incomesTotalCents)}
              </p>
            </div>
            <div className="rounded-xl border border-red-200/80 bg-red-50/70 p-3 dark:border-red-900/50 dark:bg-red-950/30">
              <p className="text-[11px] font-semibold text-red-700 dark:text-red-300">
                - Saídas em Conta ({allBalanceCashOutflows.length})
              </p>
              <p className="mt-1 tabular-nums text-base font-bold text-red-600 dark:text-red-400">
                -{formatBRL(balanceBreakdown.totalOutflowsCents)}
              </p>
            </div>
            <div className="rounded-xl border border-blue-200/80 bg-blue-50/70 p-3 dark:border-blue-900/50 dark:bg-blue-950/30">
              <p className="text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                = Saldo Disponível
              </p>
              <p
                className={`mt-1 tabular-nums text-base font-extrabold ${
                  balanceBreakdown.availableBalanceCents < 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-blue-700 dark:text-blue-300'
                }`}
              >
                {formatBRL(balanceBreakdown.availableBalanceCents)}
              </p>
            </div>
          </div>

          {/* Explicação clara da regra de cálculo */}
          <div className="flex items-start gap-2.5 rounded-xl border border-blue-200/70 bg-blue-50/50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700 dark:border-blue-900/40 dark:bg-blue-950/20 dark:text-slate-300">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
            <div className="space-y-1">
              <p>
                <strong>Como é calculado:</strong> considera o <strong>saldo inicial</strong> +{' '}
                <strong>todas as receitas</strong> de todo o histórico −{' '}
                <strong>todas as despesas pagas em conta</strong> (PIX, débito, dinheiro, boleto,
                transferência e faturas de cartão marcadas como pagas).
              </p>
              <p className="text-slate-500 dark:text-slate-400">
                Compras no crédito ainda não pagas, reserva de emergência e investimentos não são
                descontados ou somados aqui (aparecem no Patrimônio Acumulado).
                {balanceBreakdown.excludedCreditExpensesCount > 0 && (
                  <>
                    {' '}
                    Há{' '}
                    <strong>{balanceBreakdown.excludedCreditExpensesCount}</strong> despesa(s)
                    marcada(s) como cartão de crédito (
                    {formatBRL(balanceBreakdown.excludedCreditExpensesCents)}) fora deste saldo.
                  </>
                )}
              </p>
            </div>
          </div>

          {/* Abas de filtro */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setBalanceModalTab('todos')}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  balanceModalTab === 'todos'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                Todos ({balanceBreakdown.incomeItems.length + allBalanceCashOutflows.length})
              </button>
              <button
                type="button"
                onClick={() => setBalanceModalTab('entradas')}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  balanceModalTab === 'entradas'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                Receitas ({balanceBreakdown.incomeItems.length})
              </button>
              <button
                type="button"
                onClick={() => setBalanceModalTab('saidas')}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  balanceModalTab === 'saidas'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                Saídas ({allBalanceCashOutflows.length})
              </button>
            </div>

            {balanceBreakdown.invoicePaymentItems.length > 0 && (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Inclui {balanceBreakdown.invoicePaymentItems.length} fatura(s) paga(s):{' '}
                <strong className="tabular-nums text-slate-800 dark:text-slate-100">
                  {formatBRL(balanceBreakdown.invoicePaymentsTotalCents)}
                </strong>
              </span>
            )}
          </div>

          {/* Lista detalhada dos valores contados */}
          {balanceMovements.length === 0 && balanceBreakdown.initialBalanceCents === 0 ? (
            <EmptyState
              icon={<Wallet className="h-5 w-5" />}
              title="Nenhum valor contabilizado ainda"
              description="Cadastre seu saldo inicial em Configurações ou lance receitas e despesas para acompanhar o saldo disponível."
            />
          ) : (
            <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {balanceModalTab === 'todos' && balanceBreakdown.initialBalanceCents !== 0 && (
                <div className="flex items-center justify-between gap-3 bg-slate-50/70 px-4 py-3 text-sm dark:bg-slate-800/40">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        Saldo inicial informado
                      </p>
                      <Badge tone="info">Configurações</Badge>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Valor base configurado na conta
                    </p>
                  </div>
                  <span
                    className={`shrink-0 tabular-nums font-bold ${
                      balanceBreakdown.initialBalanceCents >= 0
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {formatBRL(balanceBreakdown.initialBalanceCents, { showSign: true })}
                  </span>
                </div>
              )}

              {balanceMovements.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Nenhum lançamento nesta categoria.
                </p>
              ) : (
                balanceMovements.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-sm transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate font-semibold text-slate-900 dark:text-white">
                          {tx.description}
                        </p>
                        {tx.isInvoicePayment ? (
                          <Badge tone="purple">Pagamento de fatura</Badge>
                        ) : tx.type === 'income' ? (
                          <Badge tone="success">Receita</Badge>
                        ) : (
                          <Badge tone="neutral">
                            {tx.paymentMethod ? PAYMENT_METHOD_LABELS[tx.paymentMethod] : 'Conta'}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {tx.category} • {formatDateBR(tx.date)}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 tabular-nums font-bold ${
                        tx.type === 'income'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'}
                      {formatBRL(tx.amountCents)}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Atalhos */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setBalanceModalOpen(false);
                  setActiveModule('transactions');
                }}
              >
                Gerenciar no Extrato
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setBalanceModalOpen(false);
                  setActiveModule('settings');
                }}
              >
                Ajustar Saldo Inicial
              </Button>
            </div>
            <Button size="sm" onClick={() => setBalanceModalOpen(false)}>
              Fechar
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal Detalhamento de Despesas Fixas e Parcelas do Mês */}
      <Modal
        open={expensesModalOpen}
        onClose={() => setExpensesModalOpen(false)}
        title={`Despesas Fixas — ${formatMonthLabel(activeMonth)}`}
        subtitle="Inclui despesas fixas lançadas diretamente e parcelas de compras parceladas no cartão de crédito."
        maxWidth="lg"
      >
        <div className="space-y-4">
          {/* Resumo das Fixas */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-red-200/80 bg-red-50/70 p-3 dark:border-red-900/50 dark:bg-red-950/30">
              <p className="text-[11px] font-semibold text-red-700 dark:text-red-300">
                Total de Fixas ({fixedExpenseItems.length})
              </p>
              <p className="mt-1 tabular-nums text-lg font-bold text-red-600 dark:text-red-400">
                {formatBRL(monthMetrics.fixedExpenseCents)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/50">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Fixas Diretas ({fixedDirectItems.length})
              </p>
              <p className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-white">
                {formatBRL(fixedDirectTotalCents)}
              </p>
            </div>
            <div className="rounded-xl border border-violet-200/80 bg-violet-50/70 p-3 dark:border-violet-900/50 dark:bg-violet-950/30">
              <p className="text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                Parcelas no Cartão ({fixedCardItems.length})
              </p>
              <p className="mt-1 tabular-nums text-lg font-bold text-violet-700 dark:text-violet-300">
                {formatBRL(fixedCardTotalCents)}
              </p>
            </div>
          </div>

          {/* Filtro Fixas vs Todas as Despesas do Mês */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setExpensesModalTab('fixas')}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  expensesModalTab === 'fixas'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                Despesas Fixas ({fixedExpenseItems.length})
              </button>
              <button
                type="button"
                onClick={() => setExpensesModalTab('todas')}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  expensesModalTab === 'todas'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                Todas do mês ({allExpenseItemsSorted.length})
              </button>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Total geral do mês:{' '}
              <strong className="tabular-nums text-slate-800 dark:text-slate-100">
                {formatBRL(monthMetrics.expenseCents)}
              </strong>
            </span>
          </div>

          {/* Lista detalhada */}
          {displayedExpenseItems.length === 0 ? (
            <EmptyState
              icon={<TrendingDown className="h-5 w-5" />}
              title={
                expensesModalTab === 'fixas'
                  ? 'Nenhuma despesa fixa neste mês'
                  : 'Nenhuma despesa neste mês'
              }
              description={
                expensesModalTab === 'fixas'
                  ? 'Despesas marcadas como Fixas e compras parceladas (2x ou mais) no cartão de crédito aparecerão aqui.'
                  : 'Cadastre uma despesa ou compra no cartão para acompanhar os gastos deste mês.'
              }
            />
          ) : (
            <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {displayedExpenseItems.map((item) => {
                const cleanTitle =
                  item.source === 'card_installment' && item.installmentLabel
                    ? item.description.replace(` (${item.installmentLabel})`, '')
                    : item.description;

                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-sm transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate font-semibold text-slate-900 dark:text-white">
                          {cleanTitle}
                        </p>
                        {item.source === 'card_installment' ? (
                          <>
                            <Badge tone="purple">
                              <CreditCard className="h-3 w-3" />
                              {item.cardName || 'Cartão'}
                            </Badge>
                            {item.installmentLabel && (
                              <Badge tone="info">Parcela {item.installmentLabel}</Badge>
                            )}
                          </>
                        ) : (
                          <>
                            <Badge tone={item.expenseType === 'fixa' ? 'info' : 'warning'}>
                              {item.expenseType === 'fixa' ? 'Fixa' : 'Variável'}
                            </Badge>
                            {item.recurrence !== 'unica' && (
                              <Badge tone="neutral">
                                <Repeat className="h-3 w-3" />
                                {RECURRENCE_LABELS[item.recurrence]}
                              </Badge>
                            )}
                          </>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {item.category} •{' '}
                        {item.source === 'card_installment'
                          ? `Compra em ${formatDateBR(item.date)}`
                          : formatDateBR(item.date)}
                      </p>
                    </div>
                    <span className="shrink-0 tabular-nums font-bold text-red-600 dark:text-red-400">
                      -{formatBRL(item.amountCents)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Atalhos */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setExpensesModalOpen(false);
                  setActiveModule('transactions');
                }}
              >
                Ver Receitas e Despesas
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setExpensesModalOpen(false);
                  setActiveModule('cards');
                }}
              >
                <CreditCard className="h-3.5 w-3.5" />
                Ver Cartões e Parcelas
              </Button>
            </div>
            <Button size="sm" onClick={() => setExpensesModalOpen(false)}>
              Fechar
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
