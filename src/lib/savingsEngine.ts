import { RecommendationStatus, UserFinancialData } from '@/types/finance';
import { getMonthMetrics } from './analytics';
import { formatMonthLabel, shiftMonthKey } from './date';
import { formatBRL, formatPercent, percentage, sumCents } from './money';

export interface SavingsOpportunity {
  id: string;
  kind:
    | 'top_category'
    | 'unusual_increase'
    | 'subscriptions'
    | 'recurring_expense'
    | 'budget_overrun'
    | 'variable_reduction';
  title: string;
  identifiedExpense: string;
  currentSituation: string;
  monthlyPotentialCents: number;
  actionSuggestion: string;
  savings1mCents: number;
  savings6mCents: number;
  savings12mCents: number;
  status: RecommendationStatus;
  severity: 'alta' | 'media' | 'baixa';
}

export interface SavingsAnalysisSummary {
  month: string;
  opportunities: SavingsOpportunity[];
  totalMonthlyPotentialCents: number;
  total6mPotentialCents: number;
  total12mPotentialCents: number;
  activeMonthlyPotentialCents: number; // excluindo concluídas / não aplicáveis
  completedMonthlySavingsCents: number;
  topCategories: { category: string; amountCents: number; sharePct: number }[];
  subscriptionsTotalCents: number;
  recurringExpensesTotalCents: number;
  hasEnoughData: boolean;
}

const DISCRETIONARY_CATEGORIES = [
  'Lazer',
  'Compras pessoais',
  'Alimentação',
  'Assinaturas',
  'Outros gastos',
];

/**
 * Motor "Economize Mais": analisa exclusivamente os lançamentos reais cadastrados pelo usuário.
 * Nunca inventa despesas, marcas ou valores fictícios.
 */
export function analyzeSavingsOpportunities(
  data: UserFinancialData,
  monthKey: string
): SavingsAnalysisSummary {
  const current = getMonthMetrics(data, monthKey);
  const prevMonthKey = shiftMonthKey(monthKey, -1);
  const prev = getMonthMetrics(data, prevMonthKey);
  const prev2 = getMonthMetrics(data, shiftMonthKey(monthKey, -2));

  const getStatus = (id: string): RecommendationStatus =>
    data.recommendationStates[id]?.status || 'pendente';

  const opportunities: SavingsOpportunity[] = [];
  const hasEnoughData = current.expenseCents > 0;

  // 1. Assinaturas recorrentes reais
  const subscriptionItems = current.expenseItems.filter(
    (e) =>
      e.category === 'Assinaturas' ||
      /assinatura|streaming|netflix|spotify|prime|youtube|disney|hbo|max|icloud|globoplay|plano/i.test(
        e.description
      )
  );
  const subscriptionsTotalCents = sumCents(subscriptionItems.map((i) => i.amountCents));

  if (subscriptionsTotalCents > 0) {
    // Sugere economia realista de 35% revisando serviços pouco usados
    const potential = Math.max(100, Math.round(subscriptionsTotalCents * 0.35));
    const id = `subs-${monthKey}`;
    opportunities.push({
      id,
      kind: 'subscriptions',
      title: 'Revisão de assinaturas recorrentes',
      identifiedExpense: `Assinaturas (${subscriptionItems.length} ${subscriptionItems.length === 1 ? 'lançamento' : 'lançamentos'})`,
      currentSituation: `Você possui ${formatBRL(subscriptionsTotalCents)} em assinaturas e serviços recorrentes em ${formatMonthLabel(monthKey)}.`,
      monthlyPotentialCents: potential,
      actionSuggestion: `Revise cada serviço contratado (${subscriptionItems.slice(0, 3).map((s) => s.description).join(', ')}${subscriptionItems.length > 3 ? ' e outros' : ''}) e cancele ou migre para planos mais econômicos os que pouco utiliza.`,
      savings1mCents: potential,
      savings6mCents: potential * 6,
      savings12mCents: potential * 12,
      status: getStatus(id),
      severity: subscriptionsTotalCents >= 10000 ? 'alta' : 'media',
    });
  }

  // 2. Aumentos incomuns por categoria em relação ao mês anterior
  const prevCatMap = new Map(prev.byCategory.map((c) => [c.category, c.amountCents]));
  const prev2CatMap = new Map(prev2.byCategory.map((c) => [c.category, c.amountCents]));

  for (const cat of current.byCategory) {
    const prevAmount = prevCatMap.get(cat.category) || 0;
    const prev2Amount = prev2CatMap.get(cat.category) || 0;
    const baseline =
      prevAmount > 0 && prev2Amount > 0
        ? Math.round((prevAmount + prev2Amount) / 2)
        : prevAmount;

    if (baseline > 0 && cat.amountCents > baseline) {
      const diffCents = cat.amountCents - baseline;
      const increasePct = percentage(diffCents, baseline);
      if (increasePct >= 15 && diffCents >= 2000) {
        const id = `spike-${cat.category}-${monthKey}`;
        opportunities.push({
          id,
          kind: 'unusual_increase',
          title: `Alta incomum em ${cat.category}`,
          identifiedExpense: `${cat.category} (+${formatPercent(increasePct, 0)})`,
          currentSituation: `Suas despesas com ${cat.category} aumentaram ${formatPercent(increasePct, 0)} em relação à média anterior (de ${formatBRL(baseline)} para ${formatBRL(cat.amountCents)}).`,
          monthlyPotentialCents: diffCents,
          actionSuggestion: `Defina um teto mensal de ${formatBRL(baseline)} para ${cat.category} no módulo de Orçamentos para retornar ao seu patamar habitual.`,
          savings1mCents: diffCents,
          savings6mCents: diffCents * 6,
          savings12mCents: diffCents * 12,
          status: getStatus(id),
          severity: increasePct >= 30 ? 'alta' : 'media',
        });
      }
    }
  }

  // 3. Análise específica de Delivery / Restaurantes (se realmente houver lançamentos)
  const deliveryItems = current.expenseItems.filter((e) =>
    /delivery|ifood|rappi|uber\s*eats|lanche|pizza|hamb[úu]rguer|restaurante|fast\s*food/i.test(
      e.description
    )
  );
  const deliveryTotal = sumCents(deliveryItems.map((i) => i.amountCents));
  if (deliveryTotal >= 4000) {
    const potential = Math.round(deliveryTotal * 0.3);
    const id = `delivery-${monthKey}`;
    opportunities.push({
      id,
      kind: 'top_category',
      title: 'Redução de gastos com delivery e alimentação fora',
      identifiedExpense: `Delivery / Alimentação fora (${deliveryItems.length} pedidos)`,
      currentSituation: `Você gastou ${formatBRL(deliveryTotal)} com delivery e refeições fora neste mês.`,
      monthlyPotentialCents: potential,
      actionSuggestion: `Reduzindo esse gasto em 30% (planejando refeições ou limitando pedidos semanais), você economizaria ${formatBRL(potential)} por mês.`,
      savings1mCents: potential,
      savings6mCents: potential * 6,
      savings12mCents: potential * 12,
      status: getStatus(id),
      severity: potential >= 8000 ? 'alta' : 'media',
    });
  }

  // 4. Categorias discricionárias com maior peso nos gastos
  for (const cat of current.byCategory.slice(0, 3)) {
    if (!DISCRETIONARY_CATEGORIES.includes(cat.category)) continue;
    if (cat.category === 'Assinaturas') continue; // já tratado acima
    if (cat.amountCents < 5000) continue;

    const cutPct = cat.sharePct >= 25 ? 0.2 : 0.15;
    const potential = Math.round(cat.amountCents * cutPct);
    const suggestedLimit = cat.amountCents - potential;
    const id = `top-cat-${cat.category}-${monthKey}`;

    // Evita redundância direta se delivery já cobriu quase toda Alimentação
    if (cat.category === 'Alimentação' && deliveryTotal > cat.amountCents * 0.7) {
      continue;
    }

    opportunities.push({
      id,
      kind: 'top_category',
      title: `Otimizar gastos em ${cat.category}`,
      identifiedExpense: `${cat.category} (${formatPercent(cat.sharePct)} das despesas)`,
      currentSituation: `${cat.category} representa ${formatBRL(cat.amountCents)} (${formatPercent(cat.sharePct)} do total gasto em ${formatMonthLabel(monthKey)}).`,
      monthlyPotentialCents: potential,
      actionSuggestion: `Estabeleça um limite sugerido de ${formatBRL(suggestedLimit)}/mês (redução de ${Math.round(cutPct * 100)}%) para liberar ${formatBRL(potential)} mensais para suas metas.`,
      savings1mCents: potential,
      savings6mCents: potential * 6,
      savings12mCents: potential * 12,
      status: getStatus(id),
      severity: cat.sharePct >= 25 ? 'alta' : 'media',
    });
  }

  // 5. Estouro de orçamento definido pelo usuário
  const budget = data.budgets[monthKey];
  if (budget) {
    for (const [category, limitCents] of Object.entries(budget.categoryLimits)) {
      if (limitCents <= 0) continue;
      const spent = current.byCategory.find((c) => c.category === category)?.amountCents || 0;
      if (spent > limitCents) {
        const excess = spent - limitCents;
        const id = `budget-over-${category}-${monthKey}`;
        opportunities.push({
          id,
          kind: 'budget_overrun',
          title: `Orçamento excedido em ${category}`,
          identifiedExpense: `${category} (acima do teto)`,
          currentSituation: `Gasto atual de ${formatBRL(spent)} frente ao orçamento planejado de ${formatBRL(limitCents)} (excedente de ${formatBRL(excess)}).`,
          monthlyPotentialCents: excess,
          actionSuggestion: `Pause gastos não essenciais em ${category} até o fechamento do mês e reavalie se o limite de ${formatBRL(limitCents)} está realista para o próximo ciclo.`,
          savings1mCents: excess,
          savings6mCents: excess * 6,
          savings12mCents: excess * 12,
          status: getStatus(id),
          severity: 'alta',
        });
      }
    }
  }

  // 6. Gastos recorrentes (exceto moradia obrigatória se baixa margem, mas analisando contas e serviços)
  const recurringDirect = data.transactions.filter(
    (t) =>
      t.type === 'expense' &&
      !t.isInvoicePayment &&
      t.recurrence !== 'unica' &&
      t.date.slice(0, 7) === monthKey
  );
  const recurringExpensesTotalCents = sumCents(recurringDirect.map((t) => t.amountCents));
  const renegotiableRecurring = recurringDirect.filter(
    (t) => t.category === 'Contas e serviços' || t.category === 'Transporte' || t.category === 'Outros gastos'
  );
  const renegotiableTotal = sumCents(renegotiableRecurring.map((t) => t.amountCents));

  if (renegotiableTotal >= 10000) {
    const potential = Math.round(renegotiableTotal * 0.12);
    const id = `recurring-reneg-${monthKey}`;
    opportunities.push({
      id,
      kind: 'recurring_expense',
      title: 'Renegociação de despesas recorrentes',
      identifiedExpense: `Contas e serviços recorrentes (${renegotiableRecurring.length} itens)`,
      currentSituation: `Você soma ${formatBRL(renegotiableTotal)} em despesas recorrentes negociáveis (como internet, telefonia ou serviços contínuos).`,
      monthlyPotentialCents: potential,
      actionSuggestion: `Pesquise planos concorrentes e solicite revisão tarifária ou descontos por fidelidade; uma redução média de 12% gera ${formatBRL(potential)} livres todo mês.`,
      savings1mCents: potential,
      savings6mCents: potential * 6,
      savings12mCents: potential * 12,
      status: getStatus(id),
      severity: 'baixa',
    });
  }

  // 7. Redução geral de despesas variáveis (impacto anual claro)
  if (current.variableExpenseCents >= 15000) {
    const potential = Math.max(5000, Math.round(current.variableExpenseCents * 0.1));
    const id = `variable-cut-${monthKey}`;
    opportunities.push({
      id,
      kind: 'variable_reduction',
      title: 'Meta de corte de 10% nos gastos variáveis',
      identifiedExpense: 'Despesas variáveis totais',
      currentSituation: `Seus gastos variáveis somam ${formatBRL(current.variableExpenseCents)} neste mês (${formatPercent(percentage(current.variableExpenseCents, current.expenseCents))} das despesas).`,
      monthlyPotentialCents: potential,
      actionSuggestion: `Se reduzir seus gastos variáveis em ${formatBRL(potential)} por mês (apenas 10%), você poderá acumular ${formatBRL(potential * 12)} em um ano.`,
      savings1mCents: potential,
      savings6mCents: potential * 6,
      savings12mCents: potential * 12,
      status: getStatus(id),
      severity: 'media',
    });
  }

  // Ordenar por potencial de economia (pendentes e em andamento primeiro)
  const sorted = opportunities.sort((a, b) => {
    const rank = (s: RecommendationStatus) =>
      s === 'em_andamento' ? 0 : s === 'pendente' ? 1 : s === 'concluida' ? 2 : 3;
    if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
    return b.monthlyPotentialCents - a.monthlyPotentialCents;
  });

  // Evita soma inflada acima do total de despesas (cap realista ao somar oportunidades distintas)
  const rawMonthlySum = sumCents(
    sorted
      .filter((o) => o.kind !== 'variable_reduction' && o.status !== 'nao_aplicavel')
      .map((o) => o.monthlyPotentialCents)
  );
  const fallbackSum =
    rawMonthlySum > 0
      ? rawMonthlySum
      : sumCents(
          sorted
            .filter((o) => o.status !== 'nao_aplicavel')
            .map((o) => o.monthlyPotentialCents)
        );
  const totalMonthlyPotentialCents = Math.min(fallbackSum, Math.round(current.expenseCents * 0.5));

  const activeMonthlyPotentialCents = Math.min(
    sumCents(
      sorted
        .filter((o) => o.status === 'pendente' || o.status === 'em_andamento')
        .filter((o) => o.kind !== 'variable_reduction' || sorted.length === 1)
        .map((o) => o.monthlyPotentialCents)
    ),
    totalMonthlyPotentialCents
  );

  const completedMonthlySavingsCents = sumCents(
    sorted.filter((o) => o.status === 'concluida').map((o) => o.monthlyPotentialCents)
  );

  return {
    month: monthKey,
    opportunities: sorted,
    totalMonthlyPotentialCents,
    total6mPotentialCents: totalMonthlyPotentialCents * 6,
    total12mPotentialCents: totalMonthlyPotentialCents * 12,
    activeMonthlyPotentialCents,
    completedMonthlySavingsCents,
    topCategories: current.byCategory.slice(0, 5),
    subscriptionsTotalCents,
    recurringExpensesTotalCents,
    hasEnoughData,
  };
}
