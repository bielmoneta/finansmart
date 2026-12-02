import React, { useMemo, useState } from 'react';
import {
  FileDown,
  FileSpreadsheet,
  BarChart3,
  TrendingUp,
  PiggyBank,
  Plus,
  CreditCard,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { useFinance } from '@/context/FinanceContext';
import {
  getCreditCardsOverview,
  getMonthMetrics,
  getMonthlyHistory,
  getTotalInvestedCents,
} from '@/lib/analytics';
import { formatMonthLabel, getLastNMonths } from '@/lib/date';
import { formatBRL, formatPercent, fromCents, percentage, sumCents } from '@/lib/money';
import { exportFinancialReportPDF, exportTransactionsCSV } from '@/lib/csvAndPdf';
import { CATEGORY_COLORS } from '@/types/finance';
import { Button, Card, EmptyState, Select, StatCard } from '@/components/ui/Primitives';

type ReportRange = '1m' | '3m' | '6m' | '12m' | 'year';

export const ReportsPage: React.FC = () => {
  const { data, activeMonth, showToast, setQuickTransactionOpen } = useFinance();
  const [range, setRange] = useState<ReportRange>('6m');

  const months = useMemo(() => {
    if (range === '1m') return [activeMonth];
    if (range === '3m') return getLastNMonths(activeMonth, 3);
    if (range === '6m') return getLastNMonths(activeMonth, 6);
    if (range === '12m') return getLastNMonths(activeMonth, 12);
    const year = activeMonth.slice(0, 4);
    return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  }, [range, activeMonth]);

  const periodLabel = useMemo(() => {
    if (range === '1m') return formatMonthLabel(activeMonth);
    if (range === 'year') return `Ano de ${activeMonth.slice(0, 4)}`;
    return `${formatMonthLabel(months[0], true)} a ${formatMonthLabel(months[months.length - 1], true)}`;
  }, [range, activeMonth, months]);

  const report = useMemo(() => {
    if (!data) return null;
    const perMonth = months.map((m) => getMonthMetrics(data, m));
    const history = getMonthlyHistory(data, months[months.length - 1], months.length);

    const totalIncome = sumCents(perMonth.map((m) => m.incomeCents));
    const totalExpense = sumCents(perMonth.map((m) => m.expenseCents));
    const totalSaved = totalIncome - totalExpense;
    const totalFixed = sumCents(perMonth.map((m) => m.fixedExpenseCents));
    const totalVariable = sumCents(perMonth.map((m) => m.variableExpenseCents));

    const catMap = new Map<string, number>();
    for (const m of perMonth) {
      for (const c of m.byCategory) {
        catMap.set(c.category, (catMap.get(c.category) || 0) + c.amountCents);
      }
    }
    const byCategory = Array.from(catMap.entries())
      .map(([category, amountCents]) => ({
        category,
        amountCents,
        amount: fromCents(amountCents),
        sharePct: percentage(amountCents, totalExpense),
        color: CATEGORY_COLORS[category] || '#3B82F6',
      }))
      .sort((a, b) => b.amountCents - a.amountCents);

    const monthSet = new Set(months);
    const periodTransactions = data.transactions.filter(
      (t) => !t.isInvoicePayment && monthSet.has(t.date.slice(0, 7))
    );
    const cardsOverview = getCreditCardsOverview(data, months);

    const totalAportes = sumCents(
      data.investments.flatMap((inv) =>
        inv.movements
          .filter((mov) => mov.type === 'aporte' && monthSet.has(mov.date.slice(0, 7)))
          .map((mov) => mov.amountCents)
      )
    );

    return {
      perMonth,
      history,
      totalIncome,
      totalExpense,
      totalSaved,
      totalFixed,
      totalVariable,
      byCategory,
      periodTransactions,
      cardsOverview,
      totalAportes,
    };
  }, [data, months]);

  if (!data || !report) return null;

  const tooltipStyle = {
    backgroundColor: data.profile.theme === 'dark' ? '#0f172a' : '#ffffff',
    borderColor: data.profile.theme === 'dark' ? '#334155' : '#e2e8f0',
    borderRadius: '12px',
    fontSize: '12px',
  };

  const fixedVarData = [
    { name: 'Despesas Fixas', value: fromCents(report.totalFixed), cents: report.totalFixed, color: '#2563EB' },
    { name: 'Despesas Variáveis', value: fromCents(report.totalVariable), cents: report.totalVariable, color: '#F59E0B' },
  ];

  const hasReportData =
    report.totalIncome > 0 ||
    report.totalExpense > 0 ||
    report.totalAportes > 0 ||
    report.cardsOverview.periodInvoicePaymentsTotalCents > 0 ||
    report.periodTransactions.length > 0;

  return (
    <div className="space-y-6">
      {/* Header e Exportações */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Relatórios e Análises Financeiras
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Período selecionado: <strong>{periodLabel}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-44">
            <Select value={range} onChange={(e) => setRange(e.target.value as ReportRange)}>
              <option value="1m">Mês selecionado</option>
              <option value="3m">Últimos 3 meses</option>
              <option value="6m">Últimos 6 meses</option>
              <option value="12m">Últimos 12 meses</option>
              <option value="year">Ano completo ({activeMonth.slice(0, 4)})</option>
            </Select>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={!hasReportData}
            onClick={() => {
              exportTransactionsCSV(
                report.periodTransactions,
                `finansmart-relatorio-${range}.csv`
              );
              showToast({ type: 'success', title: 'Relatório CSV exportado!' });
            }}
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            Exportar CSV
          </Button>
          <Button
            size="sm"
            disabled={!hasReportData}
            onClick={() => {
              exportFinancialReportPDF(data, months, periodLabel);
              showToast({ type: 'success', title: 'Relatório PDF gerado com sucesso!' });
            }}
          >
            <FileDown className="h-4 w-4" />
            Exportar PDF
          </Button>
        </div>
      </div>

      {/* KPIs do Período */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Receitas no Período"
          value={formatBRL(report.totalIncome)}
          subtitle={
            report.totalIncome > 0
              ? `Média: ${formatBRL(Math.round(report.totalIncome / months.length))}/mês`
              : 'Nenhuma receita registrada'
          }
          icon={<TrendingUp className="h-5 w-5" />}
          tone={report.totalIncome > 0 ? 'positive' : 'default'}
        />
        <StatCard
          title="Despesas de Consumo no Período"
          value={formatBRL(report.totalExpense)}
          subtitle={
            report.totalExpense > 0
              ? `Média: ${formatBRL(Math.round(report.totalExpense / months.length))}/mês (sem duplicar faturas)`
              : 'Nenhuma despesa registrada'
          }
          icon={<BarChart3 className="h-5 w-5" />}
          tone={report.totalExpense > 0 ? 'negative' : 'default'}
        />
        <StatCard
          title="Economia Acumulada"
          value={
            report.totalSaved === 0
              ? formatBRL(0)
              : formatBRL(report.totalSaved, { showSign: true })
          }
          subtitle={
            report.totalIncome > 0
              ? `Taxa média: ${formatPercent(percentage(report.totalSaved, report.totalIncome))}`
              : 'Sem base de receitas no período'
          }
          icon={<PiggyBank className="h-5 w-5" />}
          tone={
            report.totalSaved > 0 ? 'positive' : report.totalSaved < 0 ? 'negative' : 'default'
          }
        />
        <StatCard
          title="Aportes em Investimentos"
          value={formatBRL(report.totalAportes)}
          subtitle={`Total aplicado na carteira: ${formatBRL(getTotalInvestedCents(data))}`}
          icon={<TrendingUp className="h-5 w-5" />}
          tone={report.totalAportes > 0 ? 'info' : 'default'}
        />
      </div>

      {/* Bloco Separado de Cartões, Faturas e Saídas de Caixa em Pagamentos */}
      {(data.creditCards.length > 0 || report.cardsOverview.periodInvoicePayments.length > 0) && (
        <Card>
          <div className="mb-3 flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-violet-600 dark:text-violet-400" />
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Cartões de Crédito e Pagamentos de Faturas ({periodLabel})
              </h3>
              <p className="text-xs text-slate-500">
                Saídas de caixa para quitação de faturas são acompanhadas separadamente das despesas
                de consumo.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-teal-200/70 bg-teal-50/50 p-3 dark:border-teal-900/40 dark:bg-teal-950/20">
              <p className="text-[11px] font-semibold text-teal-800 dark:text-teal-300">
                Faturas Pagas no Período (Caixa)
              </p>
              <p className="mt-1 tabular-nums text-lg font-bold text-teal-700 dark:text-teal-300">
                {formatBRL(report.cardsOverview.periodInvoicePaymentsTotalCents)}
              </p>
              <p className="text-[11px] text-slate-500">
                {report.cardsOverview.periodInvoicePayments.length} pagamento(s) — não somado ao consumo
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <p className="text-[11px] font-semibold text-slate-500">Faturas em Aberto</p>
              <p className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-white">
                {formatBRL(report.cardsOverview.openInvoicesTotalCents)}
              </p>
              <p className="text-[11px] text-slate-500">
                {report.cardsOverview.overdueInvoices.length} atrasada(s) •{' '}
                {report.cardsOverview.dueSoonInvoices.length} vencendo em 7 dias
              </p>
            </div>
            <div className="rounded-xl border border-violet-200/70 bg-violet-50/50 p-3 dark:border-violet-900/40 dark:bg-violet-950/20">
              <p className="text-[11px] font-semibold text-violet-800 dark:text-violet-300">
                Limite Comprometido
              </p>
              <p className="mt-1 tabular-nums text-lg font-bold text-violet-700 dark:text-violet-300">
                {formatBRL(report.cardsOverview.totalUsedLimitCents)}
              </p>
              <p className="text-[11px] text-slate-500">Inclui parcelas futuras em aberto</p>
            </div>
            <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 p-3 dark:border-emerald-900/40 dark:bg-emerald-950/20">
              <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                Limite Disponível
              </p>
              <p className="mt-1 tabular-nums text-lg font-bold text-emerald-700 dark:text-emerald-300">
                {formatBRL(report.cardsOverview.totalAvailableLimitCents)}
              </p>
              <p className="text-[11px] text-slate-500">
                Total configurado: {formatBRL(report.cardsOverview.totalLimitCents)}
              </p>
            </div>
          </div>
        </Card>
      )}

      {!hasReportData ? (
        <EmptyState
          icon={<BarChart3 className="h-6 w-6" />}
          title="Seus relatórios aparecerão aqui conforme você registrar suas movimentações."
          description={`Não encontramos receitas, despesas ou aportes no período ${periodLabel}. Adicione lançamentos reais para visualizar comparativos mensais, gráficos e exportar em PDF ou CSV.`}
          action={
            <Button onClick={() => setQuickTransactionOpen(true)}>
              <Plus className="h-4 w-4" />
              Adicionar movimentação
            </Button>
          }
        />
      ) : (
        <>

      {/* Gráficos Principais */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <h3 className="mb-1 text-base font-bold text-slate-900 dark:text-white">
            Comparativo Mensal — Receitas, Despesas e Economia
          </h3>
          <p className="mb-4 text-xs text-slate-500">Evolução mês a mês no período</p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={report.perMonth.map((m) => ({
                  label: formatMonthLabel(m.month, true),
                  receitas: fromCents(m.incomeCents),
                  despesas: fromCents(m.expenseCents),
                  economia: fromCents(m.savedCents),
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.18} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v) => `R$ ${Number(v).toLocaleString('pt-BR')}`}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v: number) => formatBRL(Math.round(v * 100))}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="receitas" name="Receitas" fill="#10B981" radius={[5, 5, 0, 0]} />
                <Bar dataKey="despesas" name="Despesas" fill="#EF4444" radius={[5, 5, 0, 0]} />
                <Bar dataKey="economia" name="Economia" fill="#2563EB" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <h3 className="mb-1 text-base font-bold text-slate-900 dark:text-white">
            Evolução Patrimonial
          </h3>
          <p className="mb-4 text-xs text-slate-500">Crescimento consolidado ao longo do período</p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={report.history.map((h) => ({
                  label: h.label,
                  patrimonio: fromCents(h.netWorthCents),
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.18} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v) => `R$ ${Number(v).toLocaleString('pt-BR')}`}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v: number) => formatBRL(Math.round(v * 100))}
                />
                <Area
                  type="monotone"
                  dataKey="patrimonio"
                  name="Patrimônio Acumulado"
                  stroke="#2563EB"
                  fill="#2563EB"
                  fillOpacity={0.22}
                  strokeWidth={2.5}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Despesas Fixas x Variáveis + Ranking de Categorias */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <h3 className="mb-1 text-base font-bold text-slate-900 dark:text-white">
            Despesas Fixas x Variáveis
          </h3>
          <p className="mb-4 text-xs text-slate-500">Flexibilidade do seu custo de vida</p>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={fixedVarData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={76}
                  paddingAngle={3}
                >
                  {fixedVarData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v: number) => formatBRL(Math.round(v * 100))}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-2 text-xs">
            {fixedVarData.map((item) => (
              <div key={item.name} className="flex items-center justify-between">
                <span className="flex items-center gap-2 font-medium">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                  {item.name}
                </span>
                <span className="tabular-nums font-bold">
                  {formatBRL(item.cents)} ({formatPercent(percentage(item.cents, report.totalExpense))})
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <h3 className="mb-1 text-base font-bold text-slate-900 dark:text-white">
            Ranking de Gastos por Categoria
          </h3>
          <p className="mb-4 text-xs text-slate-500">Acumulado no período {periodLabel}</p>
          {report.byCategory.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">Sem despesas no período selecionado.</p>
          ) : (
            <div className="space-y-3">
              {report.byCategory.map((c) => (
                <div key={c.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {c.category}
                    </span>
                    <span className="tabular-nums font-bold text-slate-900 dark:text-white">
                      {formatBRL(c.amountCents)} ({formatPercent(c.sharePct)})
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, c.sharePct)}%`,
                        backgroundColor: c.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Tabela Comparativa Mensal */}
      <Card padding="none">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Tabela Detalhada — Comparativo Mensal
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-800/50">
                <th className="px-4 py-3">Mês</th>
                <th className="px-4 py-3 text-right">Receitas</th>
                <th className="px-4 py-3 text-right">Despesas</th>
                <th className="px-4 py-3 text-right">Fixas</th>
                <th className="px-4 py-3 text-right">Variáveis</th>
                <th className="px-4 py-3 text-right">Economia</th>
                <th className="px-4 py-3 text-right">% Comprometido</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {report.perMonth.map((m) => (
                <tr key={m.month} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-semibold">{formatMonthLabel(m.month)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatBRL(m.incomeCents)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-red-600 dark:text-red-400">
                    {formatBRL(m.expenseCents)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
                    {formatBRL(m.fixedExpenseCents)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
                    {formatBRL(m.variableExpenseCents)}
                  </td>
                  <td
                    className={`px-4 py-3 text-right tabular-nums font-bold ${
                      m.savedCents >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {formatBRL(m.savedCents, { showSign: true })}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {m.incomeCents > 0 || data.profile.monthlyIncomeCents > 0
                      ? formatPercent(m.committedPct)
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
        </>
      )}
    </div>
  );
};
