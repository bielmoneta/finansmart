import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  TrendingDown,
  PiggyBank,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Repeat,
  ArrowUpRight,
} from 'lucide-react';
import { useFinance } from '@/context/FinanceContext';
import { analyzeSavingsOpportunities } from '@/lib/savingsEngine';
import { formatMonthLabel } from '@/lib/date';
import { calculateCompoundInterest, formatBRL, formatPercent } from '@/lib/money';
import { RecommendationStatus } from '@/types/finance';
import { Badge, Button, Card, EmptyState, StatCard } from '@/components/ui/Primitives';

const STATUS_LABELS: Record<RecommendationStatus, string> = {
  pendente: 'Pendente',
  em_andamento: 'Em andamento',
  concluida: 'Concluída',
  nao_aplicavel: 'Não aplicável',
};

export const SavingsPage: React.FC = () => {
  const { data, activeMonth, setRecommendationStatus, setActiveModule } = useFinance();
  const [statusFilter, setStatusFilter] = useState<'all' | RecommendationStatus>('all');

  const analysis = useMemo(() => {
    if (!data) return null;
    return analyzeSavingsOpportunities(data, activeMonth);
  }, [data, activeMonth]);

  if (!data || !analysis) return null;

  const filteredOps = analysis.opportunities.filter(
    (op) => statusFilter === 'all' || op.status === statusFilter
  );

  // Impacto de longo prazo (5 anos) guardando vs investindo a 10% a.a. (projeção ilustrativa)
  const fiveYearProjection = calculateCompoundInterest({
    initialCents: 0,
    monthlyContributionCents: analysis.totalMonthlyPotentialCents,
    annualRatePercent: 10,
    months: 60,
    frequency: 'mensal',
  });

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Economize Mais — Inteligência Financeira
            </h2>
            <Badge tone="success">Análise Real</Badge>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Recomendações geradas exclusivamente a partir dos seus lançamentos de{' '}
            <strong>{formatMonthLabel(activeMonth)}</strong> — sem gastos inventados.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setActiveModule('budgets')}>
          Ajustar Orçamentos
          <ArrowUpRight className="h-4 w-4" />
        </Button>
      </div>

      {/* KPIs de Economia */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Economia Mensal Potencial"
          value={formatBRL(analysis.totalMonthlyPotentialCents)}
          subtitle={
            analysis.hasEnoughData
              ? 'Com base nas oportunidades reais'
              : 'Aguardando despesas registradas'
          }
          icon={<Sparkles className="h-5 w-5" />}
          tone={analysis.totalMonthlyPotentialCents > 0 ? 'positive' : 'default'}
        />
        <StatCard
          title="Impacto em 6 Meses"
          value={formatBRL(analysis.total6mPotentialCents)}
          subtitle={
            analysis.hasEnoughData
              ? 'Dinheiro livre no curto prazo'
              : 'Sem base para estimativa'
          }
          icon={<PiggyBank className="h-5 w-5" />}
          tone={analysis.total6mPotentialCents > 0 ? 'info' : 'default'}
        />
        <StatCard
          title="Impacto em 12 Meses"
          value={formatBRL(analysis.total12mPotentialCents)}
          subtitle={
            analysis.totalMonthlyPotentialCents > 0
              ? `Em 5 anos (simulado 10% a.a.): ${formatBRL(fiveYearProjection.finalAmountCents)}`
              : 'Sem base para projeção'
          }
          icon={<TrendingDown className="h-5 w-5" />}
          tone={analysis.total12mPotentialCents > 0 ? 'positive' : 'default'}
        />
        <StatCard
          title="Assinaturas e Recorrentes"
          value={formatBRL(analysis.subscriptionsTotalCents)}
          subtitle={`Total recorrente no mês: ${formatBRL(analysis.recurringExpensesTotalCents)}`}
          icon={<Repeat className="h-5 w-5" />}
          tone={analysis.subscriptionsTotalCents > 10000 ? 'warning' : 'default'}
        />
      </div>

      {/* Raio-X das Maiores Categorias */}
      {analysis.topCategories.length > 0 && (
        <Card>
          <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
            Maiores Categorias de Gastos em {formatMonthLabel(activeMonth)}
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {analysis.topCategories.map((cat, idx) => (
              <div
                key={cat.category}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40"
              >
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>#{idx + 1}</span>
                  <span className="font-semibold">{formatPercent(cat.sharePct)}</span>
                </div>
                <p className="mt-1 truncate text-sm font-bold text-slate-900 dark:text-white">
                  {cat.category}
                </p>
                <p className="mt-0.5 tabular-nums text-sm font-semibold text-red-600 dark:text-red-400">
                  {formatBRL(cat.amountCents)}
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Filtros de Status */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['all', `Todas (${analysis.opportunities.length})`],
              ['pendente', 'Pendentes'],
              ['em_andamento', 'Em andamento'],
              ['concluida', 'Concluídas'],
              ['nao_aplicavel', 'Não aplicáveis'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === key
                  ? 'bg-blue-600 text-white'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {analysis.completedMonthlySavingsCents > 0 && (
          <Badge tone="success">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Economia já ativada: {formatBRL(analysis.completedMonthlySavingsCents)}/mês
          </Badge>
        )}
      </div>

      {/* Lista de Oportunidades */}
      {!analysis.hasEnoughData ? (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" />}
          title="Cadastre suas movimentações para ativar o Economize Mais"
          description={`Ainda não encontramos despesas registradas em ${formatMonthLabel(activeMonth)}. Para manter total fidelidade aos seus dados reais, não geramos recomendações fictícias.`}
          action={
            <Button onClick={() => setActiveModule('transactions')}>
              Ir para Receitas e Despesas
            </Button>
          }
        />
      ) : filteredOps.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="h-6 w-6" />}
          title="Nenhuma oportunidade neste filtro"
          description="Altere o filtro acima para visualizar outras recomendações."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filteredOps.map((op) => {
            const sevBadge =
              op.severity === 'alta' ? (
                <Badge tone="danger">
                  <AlertTriangle className="h-3 w-3" /> Alta prioridade
                </Badge>
              ) : op.severity === 'media' ? (
                <Badge tone="warning">
                  <Clock className="h-3 w-3" /> Oportunidade relevante
                </Badge>
              ) : (
                <Badge tone="info">Otimização contínua</Badge>
              );

            return (
              <Card
                key={op.id}
                className={`flex flex-col justify-between gap-4 ${
                  op.status === 'concluida'
                    ? 'border-emerald-300/70 bg-emerald-50/20 dark:border-emerald-900/50'
                    : op.status === 'nao_aplicavel'
                    ? 'opacity-65'
                    : ''
                }`}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold tracking-wide text-blue-600 uppercase dark:text-blue-400">
                        {op.identifiedExpense}
                      </p>
                      <h3 className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
                        {op.title}
                      </h3>
                    </div>
                    {sevBadge}
                  </div>

                  <div className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      Situação atual:{' '}
                    </span>
                    {op.currentSituation}
                  </div>

                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    <strong className="text-slate-900 dark:text-white">Sugestão de ação: </strong>
                    {op.actionSuggestion}
                  </p>

                  {/* Economia estimada 1, 6 e 12 meses */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/60 p-2.5 text-center dark:border-emerald-900/50 dark:bg-emerald-950/30">
                      <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                        1 mês
                      </p>
                      <p className="tabular-nums text-sm font-bold text-emerald-700 dark:text-emerald-300">
                        {formatBRL(op.savings1mCents)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/60 p-2.5 text-center dark:border-emerald-900/50 dark:bg-emerald-950/30">
                      <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                        6 meses
                      </p>
                      <p className="tabular-nums text-sm font-bold text-emerald-700 dark:text-emerald-300">
                        {formatBRL(op.savings6mCents)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/60 p-2.5 text-center dark:border-emerald-900/50 dark:bg-emerald-950/30">
                      <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                        12 meses
                      </p>
                      <p className="tabular-nums text-sm font-bold text-emerald-700 dark:text-emerald-300">
                        {formatBRL(op.savings12mCents)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Controle de Status */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <span className="text-xs font-medium text-slate-500">Status da ação:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(STATUS_LABELS) as RecommendationStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setRecommendationStatus(op.id, st)}
                        className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-all ${
                          op.status === st
                            ? st === 'concluida'
                              ? 'bg-emerald-600 text-white'
                              : st === 'em_andamento'
                              ? 'bg-blue-600 text-white'
                              : st === 'nao_aplicavel'
                              ? 'bg-slate-600 text-white'
                              : 'bg-amber-500 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {STATUS_LABELS[st]}
                      </button>
                    ))}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {analysis.totalMonthlyPotentialCents > 0 && (
        <Card className="border-blue-200/70 bg-gradient-to-r from-blue-50/80 to-emerald-50/70 dark:border-blue-900/50 dark:from-blue-950/30 dark:to-emerald-950/20">
          <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
            <strong>Impacto no longo prazo (projeção ilustrativa):</strong> Se você direcionar os{' '}
            <strong>{formatBRL(analysis.totalMonthlyPotentialCents)}/mês</strong> identificados para
            uma meta de longo prazo, acumulará{' '}
            <strong>{formatBRL(analysis.totalMonthlyPotentialCents * 60)}</strong> em 5 anos sem
            rendimento — ou cerca de <strong>{formatBRL(fiveYearProjection.finalAmountCents)}</strong>{' '}
            em uma projeção hipotética de 10% a.a. (simulação matemática, não constitui garantia de
            retorno).
          </p>
        </Card>
      )}
    </div>
  );
};
