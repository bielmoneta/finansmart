import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Save, AlertTriangle, CheckCircle2, ShieldAlert, PieChart, Plus } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { useFinance } from '@/context/FinanceContext';
import { getMonthMetrics } from '@/lib/analytics';
import { formatMonthLabel, shiftMonthKey } from '@/lib/date';
import {
  formatBRL,
  formatCentsForInput,
  formatPercent,
  fromCents,
  parseBRLToCents,
  percentage,
  sumCents,
} from '@/lib/money';
import { Badge, Button, Card, EmptyState, Input, ProgressBar } from '@/components/ui/Primitives';

export const BudgetsPage: React.FC = () => {
  const {
    data,
    activeMonth,
    expenseCategories,
    saveMonthlyBudget,
    copyPreviousMonthBudget,
  } = useFinance();

  const existingBudget = data?.budgets[activeMonth];

  const [overallInput, setOverallInput] = useState('');
  const [categoryInputs, setCategoryInputs] = useState<Record<string, string>>({});
  const [creatingBudget, setCreatingBudget] = useState(false);

  useEffect(() => {
    if (!data) return;
    const b = data.budgets[activeMonth];
    setCreatingBudget(false);
    setOverallInput(b && b.overallLimitCents > 0 ? formatCentsForInput(b.overallLimitCents) : '');
    const map: Record<string, string> = {};
    for (const cat of expenseCategories) {
      const val = b?.categoryLimits[cat] || 0;
      map[cat] = val > 0 ? formatCentsForInput(val) : '';
    }
    setCategoryInputs(map);
  }, [data, activeMonth, expenseCategories]);

  const metrics = useMemo(() => {
    if (!data) return null;
    return getMonthMetrics(data, activeMonth);
  }, [data, activeMonth]);

  if (!data || !metrics) return null;

  const warningAt = data.profile.budgetAlertWarningPct || 70;
  const criticalAt = data.profile.budgetAlertCriticalPct || 90;

  const spentMap = new Map(metrics.byCategory.map((c) => [c.category, c.amountCents]));

  const overallLimitCents =
    parseBRLToCents(overallInput) ||
    existingBudget?.overallLimitCents ||
    sumCents(Object.values(categoryInputs).map(parseBRLToCents));

  const overallPct = percentage(metrics.expenseCents, overallLimitCents);
  const overallRemaining = overallLimitCents - metrics.expenseCents;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const categoryLimits: Record<string, number> = {};
    for (const cat of expenseCategories) {
      const c = parseBRLToCents(categoryInputs[cat] || '');
      if (c > 0) categoryLimits[cat] = c;
    }
    const parsedOverall = parseBRLToCents(overallInput);
    const sumCat = sumCents(Object.values(categoryLimits));
    saveMonthlyBudget({
      month: activeMonth,
      overallLimitCents: parsedOverall > 0 ? parsedOverall : sumCat,
      categoryLimits,
    });
  };

  const prevMonth = shiftMonthKey(activeMonth, -1);

  const categoryRows = expenseCategories.map((cat) => {
    const plannedCents = parseBRLToCents(categoryInputs[cat] || '');
    const spentCents = spentMap.get(cat) || 0;
    const remainingCents = plannedCents - spentCents;
    const pct = percentage(spentCents, plannedCents);
    return { cat, plannedCents, spentCents, remainingCents, pct };
  });

  const chartData = categoryRows
    .filter((r) => r.plannedCents > 0 || r.spentCents > 0)
    .map((r) => ({
      categoria: r.cat.length > 14 ? `${r.cat.slice(0, 12)}…` : r.cat,
      planejado: fromCents(r.plannedCents),
      realizado: fromCents(r.spentCents),
    }));

  const getStatusBadge = (pct: number, planned: number) => {
    if (planned <= 0) return <Badge tone="neutral">Sem teto</Badge>;
    if (pct > 100)
      return (
        <Badge tone="danger">
          <ShieldAlert className="h-3 w-3" /> Limite ultrapassado
        </Badge>
      );
    if (pct >= criticalAt)
      return (
        <Badge tone="danger">
          <AlertTriangle className="h-3 w-3" /> Alerta {criticalAt}%+
        </Badge>
      );
    if (pct >= warningAt)
      return (
        <Badge tone="warning">
          <AlertTriangle className="h-3 w-3" /> Atenção {warningAt}%+
        </Badge>
      );
    return (
      <Badge tone="success">
        <CheckCircle2 className="h-3 w-3" /> Saudável
      </Badge>
    );
  };

  const hasBudgetConfigured =
    Boolean(existingBudget && existingBudget.overallLimitCents > 0) || creatingBudget;
  const hasPreviousBudget = Boolean(data.budgets[prevMonth]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Planejamento e Orçamento — {formatMonthLabel(activeMonth)}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Defina tetos de gastos gerais e por categoria com alertas automáticos em {warningAt}%,{' '}
            {criticalAt}% e 100%.
          </p>
        </div>
        {hasBudgetConfigured && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => copyPreviousMonthBudget(activeMonth, prevMonth)}
            >
              <Copy className="h-4 w-4" />
              Copiar de {formatMonthLabel(prevMonth, true)}
            </Button>
            <Button size="sm" onClick={handleSave}>
              <Save className="h-4 w-4" />
              Salvar orçamento
            </Button>
          </div>
        )}
      </div>

      {!hasBudgetConfigured ? (
        <EmptyState
          icon={<PieChart className="h-6 w-6" />}
          title="Você ainda não definiu um orçamento mensal."
          description={`Estabeleça um limite geral e limites por categoria para ${formatMonthLabel(activeMonth)} para acompanhar seu consumo com alertas automáticos.`}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => setCreatingBudget(true)}>
                <Plus className="h-4 w-4" />
                Criar orçamento
              </Button>
              {hasPreviousBudget && (
                <Button
                  variant="outline"
                  onClick={() => copyPreviousMonthBudget(activeMonth, prevMonth)}
                >
                  <Copy className="h-4 w-4" />
                  Copiar de {formatMonthLabel(prevMonth, true)}
                </Button>
              )}
            </div>
          }
        />
      ) : (
        <>
          {/* Card Orçamento Mensal Geral */}
          <Card>
            <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-3">
              <div>
                <Input
                  label="Orçamento Mensal Geral (R$)"
                  placeholder="Ex: 4.500,00"
                  value={overallInput}
                  onChange={(e) => setOverallInput(e.target.value)}
                  hint="Se vazio, usa a soma automática dos limites por categoria."
                />
              </div>

              <div className="space-y-3 lg:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      Consumo Geral do Mês
                    </span>
                    {getStatusBadge(overallPct, overallLimitCents)}
                  </div>
                  <span className="tabular-nums text-sm font-bold text-slate-800 dark:text-slate-100">
                    {overallLimitCents > 0 ? `${formatPercent(overallPct)} utilizado` : 'Defina um limite'}
                  </span>
                </div>

            <ProgressBar
              percent={overallPct}
              tone="auto"
              warningAt={warningAt}
              criticalAt={criticalAt}
            />

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <p className="text-slate-500">Planejado</p>
                <p className="mt-0.5 tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                  {formatBRL(overallLimitCents)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <p className="text-slate-500">Utilizado</p>
                <p className="mt-0.5 tabular-nums text-sm font-bold text-red-600 dark:text-red-400">
                  {formatBRL(metrics.expenseCents)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <p className="text-slate-500">
                  {overallRemaining >= 0 ? 'Disponível' : 'Excedido'}
                </p>
                <p
                  className={`mt-0.5 tabular-nums text-sm font-bold ${
                    overallRemaining >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatBRL(Math.abs(overallRemaining))}
                </p>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Gráfico Planejado x Realizado */}
      {chartData.length > 0 && (
        <Card>
          <div className="mb-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Orçamento Planejado x Gasto Realizado
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Comparação visual por categoria em {formatMonthLabel(activeMonth)}
            </p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.18} />
                <XAxis dataKey="categoria" tick={{ fontSize: 11 }} />
                <YAxis
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v) => `R$ ${Number(v).toLocaleString('pt-BR')}`}
                />
                <Tooltip
                  formatter={(value: number) => formatBRL(Math.round(value * 100))}
                  contentStyle={{
                    backgroundColor: data.profile.theme === 'dark' ? '#0f172a' : '#ffffff',
                    borderColor: data.profile.theme === 'dark' ? '#334155' : '#e2e8f0',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="planejado" name="Planejado" fill="#3B82F6" radius={[6, 6, 0, 0]} />
                <Bar dataKey="realizado" name="Realizado" fill="#F97316" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      {/* Limites por Categoria */}
      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {categoryRows.map(({ cat, plannedCents, spentCents, remainingCents, pct }) => (
            <Card key={cat} padding="sm" className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">{cat}</h4>
                  <p className="text-xs text-slate-500">
                    Utilizado: <strong className="tabular-nums">{formatBRL(spentCents)}</strong>
                  </p>
                </div>
                {getStatusBadge(pct, plannedCents)}
              </div>

              <div className="flex items-center gap-3">
                <div className="w-40 shrink-0">
                  <Input
                    placeholder="Limite (R$)"
                    value={categoryInputs[cat] || ''}
                    onChange={(e) =>
                      setCategoryInputs((prev) => ({ ...prev, [cat]: e.target.value }))
                    }
                    aria-label={`Limite mensal para ${cat}`}
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">
                      {plannedCents > 0
                        ? remainingCents >= 0
                          ? `Saldo: ${formatBRL(remainingCents)}`
                          : `Excedido em ${formatBRL(Math.abs(remainingCents))}`
                        : 'Defina um limite'}
                    </span>
                    <span className="tabular-nums font-semibold">
                      {plannedCents > 0 ? formatPercent(pct, 0) : '-'}
                    </span>
                  </div>
                  <ProgressBar
                    percent={plannedCents > 0 ? pct : 0}
                    tone="auto"
                    height="sm"
                    warningAt={warningAt}
                    criticalAt={criticalAt}
                  />
                </div>
              </div>
            </Card>
          ))}
        </div>

        <div className="flex justify-end">
          <Button type="submit" size="lg">
            <Save className="h-4 w-4" />
            Salvar planejamento de {formatMonthLabel(activeMonth)}
          </Button>
        </div>
      </form>
        </>
      )}
    </div>
  );
};
