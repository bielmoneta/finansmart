import {
  CardPurchase,
  CreditCard,
  ESSENTIAL_EXPENSE_CATEGORIES,
  Transaction,
  UserFinancialData,
} from '@/types/finance';
import {
  clampDayInMonth,
  currentMonthKey,
  daysInMonth,
  formatMonthLabel,
  getLastNMonths,
  shiftMonthKey,
  todayISO,
} from './date';
import { formatBRL, formatPercent, percentage, splitInstallmentsCents, sumCents } from './money';

export interface CardInstallmentEntry {
  purchaseId: string;
  cardId: string;
  cardName: string;
  description: string;
  category: string;
  installmentNumber: number;
  totalInstallments: number;
  amountCents: number;
  invoiceMonth: string; // YYYY-MM
  purchaseDate: string;
  isPaid: boolean;
}

export interface CardInvoiceSummary {
  key: string; // `${cardId}:${month}`
  cardId: string;
  cardName: string;
  cardColor: string;
  month: string; // YYYY-MM
  closingDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  totalCents: number;
  items: CardInstallmentEntry[];
  status: 'paga' | 'fechada' | 'aberta' | 'futura';
  paidDate?: string;
}

/**
 * Gera todas as parcelas de todas as compras no cartão alocadas para um determinado mês de fatura (YYYY-MM).
 * Garante divisão exata em centavos sem duplicidade.
 */
export function getCardInstallmentsForMonth(
  data: UserFinancialData,
  monthKey: string,
  cardIdFilter?: string
): CardInstallmentEntry[] {
  const cardMap = new Map<string, CreditCard>(data.creditCards.map((c) => [c.id, c]));
  const entries: CardInstallmentEntry[] = [];

  for (const purchase of data.cardPurchases) {
    if (cardIdFilter && purchase.cardId !== cardIdFilter) continue;
    const card = cardMap.get(purchase.cardId);
    if (!card) continue;

    const installmentAmounts = splitInstallmentsCents(purchase.totalCents, purchase.installments);

    for (let i = 0; i < purchase.installments; i++) {
      const targetMonth = shiftMonthKey(purchase.firstInvoiceMonth, i);
      if (targetMonth === monthKey) {
        const key = `${purchase.cardId}:${monthKey}`;
        entries.push({
          purchaseId: purchase.id,
          cardId: purchase.cardId,
          cardName: card.name,
          description: purchase.description,
          category: purchase.category,
          installmentNumber: i + 1,
          totalInstallments: purchase.installments,
          amountCents: installmentAmounts[i],
          invoiceMonth: monthKey,
          purchaseDate: purchase.purchaseDate,
          isPaid: Boolean(data.paidInvoices[key]),
        });
      }
    }
  }

  return entries.sort((a, b) => b.amountCents - a.amountCents);
}

/**
 * Calcula resumo completo da fatura de um cartão em um determinado mês.
 */
export function getCardInvoiceSummary(
  data: UserFinancialData,
  card: CreditCard,
  monthKey: string
): CardInvoiceSummary {
  const items = getCardInstallmentsForMonth(data, monthKey, card.id);
  const totalCents = sumCents(items.map((i) => i.amountCents));
  const key = `${card.id}:${monthKey}`;
  const paid = data.paidInvoices[key];

  // Se o fechamento é depois do vencimento (ex: fecha dia 25, vence dia 05), o fechamento ocorre no mês anterior
  const closingMonth = card.closingDay > card.dueDay ? shiftMonthKey(monthKey, -1) : monthKey;
  const closingDate = clampDayInMonth(closingMonth, card.closingDay);
  const dueDate = clampDayInMonth(monthKey, card.dueDay);

  const today = todayISO();
  let status: CardInvoiceSummary['status'] = 'aberta';
  if (paid) {
    status = 'paga';
  } else if (today > closingDate) {
    status = 'fechada';
  } else if (monthKey > currentMonthKey()) {
    status = 'futura';
  }

  return {
    key,
    cardId: card.id,
    cardName: card.name,
    cardColor: card.color,
    month: monthKey,
    closingDate,
    dueDate,
    totalCents,
    items,
    status,
    paidDate: paid?.paidDate,
  };
}

/**
 * Calcula o limite atualmente comprometido em um cartão (soma de todas as parcelas em faturas ainda não pagas).
 */
export function getCardUsedLimitCents(data: UserFinancialData, cardId: string): number {
  let used = 0;
  for (const purchase of data.cardPurchases) {
    if (purchase.cardId !== cardId) continue;
    const amounts = splitInstallmentsCents(purchase.totalCents, purchase.installments);
    for (let i = 0; i < purchase.installments; i++) {
      const targetMonth = shiftMonthKey(purchase.firstInvoiceMonth, i);
      const key = `${cardId}:${targetMonth}`;
      if (!data.paidInvoices[key]) {
        used += amounts[i];
      }
    }
  }
  return used;
}

export interface MonthTransactionView {
  transaction: Transaction;
  effectiveDate: string; // YYYY-MM-DD (data original ou projetada no mês)
  isProjectedRecurring: boolean;
  originMonth?: string; // YYYY-MM da data inicial da recorrência
}

/**
 * Retorna todas as transações efetivas de um mês (YYYY-MM):
 * - Transações reais cuja data pertence a `monthKey`.
 * - Projeções de transações recorrentes (`mensal` ou `anual`) iniciadas em meses anteriores
 *   (`txMonth < monthKey`), deduplicadas por tipo + descrição para nunca gerar duplicidade.
 */
export function getTransactionsForMonth(
  data: UserFinancialData,
  monthKey: string
): MonthTransactionView[] {
  const direct = data.transactions.filter((t) => t.date.slice(0, 7) === monthKey);
  const views: MonthTransactionView[] = direct.map((transaction) => ({
    transaction,
    effectiveDate: transaction.date,
    isProjectedRecurring: false,
  }));

  const existingKeys = new Set(
    direct
      .filter((t) => !t.isInvoicePayment)
      .map((t) => `${t.type}:${t.description.trim().toLowerCase()}`)
  );

  const recurringCandidates = data.transactions
    .filter((t) => {
      if (t.isInvoicePayment) return false;
      const txMonth = t.date.slice(0, 7);
      if (txMonth >= monthKey) return false;
      if (t.recurrence === 'mensal') return true;
      if (t.recurrence === 'anual') {
        return txMonth.slice(5, 7) === monthKey.slice(5, 7);
      }
      return false;
    })
    .sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });

  const seenProjected = new Set<string>();
  for (const tpl of recurringCandidates) {
    const key = `${tpl.type}:${tpl.description.trim().toLowerCase()}`;
    if (existingKeys.has(key) || seenProjected.has(key)) continue;
    seenProjected.add(key);
    const day = Number(tpl.date.slice(8, 10)) || 1;
    views.push({
      transaction: tpl,
      effectiveDate: clampDayInMonth(monthKey, day),
      isProjectedRecurring: true,
      originMonth: tpl.date.slice(0, 7),
    });
  }

  return views;
}

/**
 * Retorna despesas efetivas de um mês (YYYY-MM), evitando duplicidade:
 * - Inclui transações diretas de despesa e recorrências mensais/anuais aplicáveis ao mês
 *   (exceto pagamentos de fatura de cartão, já contabilizados por parcela/categoria).
 * - Inclui parcelas de compras no cartão alocadas para aquele mês específico.
 */
export interface EffectiveExpenseItem {
  id: string;
  description: string;
  category: string;
  amountCents: number;
  date: string;
  expenseType: 'fixa' | 'variavel';
  recurrence: Transaction['recurrence'];
  source: 'transaction' | 'card_installment';
  cardName?: string;
  installmentLabel?: string;
  isProjectedRecurring?: boolean;
}

export function getEffectiveExpensesForMonth(
  data: UserFinancialData,
  monthKey: string
): EffectiveExpenseItem[] {
  const direct: EffectiveExpenseItem[] = getTransactionsForMonth(data, monthKey)
    .filter(({ transaction: t }) => t.type === 'expense' && !t.isInvoicePayment)
    .map(({ transaction: t, effectiveDate, isProjectedRecurring }) => ({
      id: isProjectedRecurring ? `rec-${t.id}-${monthKey}` : t.id,
      description: t.description,
      category: t.category,
      amountCents: t.amountCents,
      date: effectiveDate,
      expenseType: t.expenseType || 'variavel',
      recurrence: t.recurrence,
      source: 'transaction',
      isProjectedRecurring,
    }));

  const cardItems: EffectiveExpenseItem[] = getCardInstallmentsForMonth(data, monthKey).map(
    (entry) => ({
      id: `card-${entry.purchaseId}-${entry.installmentNumber}`,
      description: `${entry.description} (${entry.installmentNumber}/${entry.totalInstallments})`,
      category: entry.category,
      amountCents: entry.amountCents,
      date: entry.purchaseDate,
      expenseType: entry.totalInstallments > 1 ? 'fixa' : 'variavel',
      recurrence: 'unica',
      source: 'card_installment',
      cardName: entry.cardName,
      installmentLabel: `${entry.installmentNumber}/${entry.totalInstallments}`,
    })
  );

  return [...direct, ...cardItems];
}

export interface MonthMetrics {
  month: string;
  incomeCents: number;
  expenseCents: number;
  savedCents: number;
  committedPct: number;
  fixedExpenseCents: number;
  variableExpenseCents: number;
  byCategory: { category: string; amountCents: number; sharePct: number }[];
  expenseItems: EffectiveExpenseItem[];
  incomeTransactions: Transaction[];
}

export function getMonthMetrics(data: UserFinancialData, monthKey: string): MonthMetrics {
  const incomeTransactions = getTransactionsForMonth(data, monthKey)
    .filter(({ transaction: t }) => t.type === 'income')
    .map(({ transaction, effectiveDate }) =>
      transaction.date === effectiveDate ? transaction : { ...transaction, date: effectiveDate }
    );
  const incomeCents = sumCents(incomeTransactions.map((t) => t.amountCents));

  const expenseItems = getEffectiveExpensesForMonth(data, monthKey);
  const expenseCents = sumCents(expenseItems.map((e) => e.amountCents));

  const savedCents = incomeCents - expenseCents;
  const baseIncome = incomeCents > 0 ? incomeCents : data.profile.monthlyIncomeCents;
  const committedPct = baseIncome > 0 ? percentage(expenseCents, baseIncome) : 0;

  let fixedExpenseCents = 0;
  let variableExpenseCents = 0;
  const catMap = new Map<string, number>();

  for (const item of expenseItems) {
    if (item.expenseType === 'fixa') {
      fixedExpenseCents += item.amountCents;
    } else {
      variableExpenseCents += item.amountCents;
    }
    catMap.set(item.category, (catMap.get(item.category) || 0) + item.amountCents);
  }

  const byCategory = Array.from(catMap.entries())
    .map(([category, amountCents]) => ({
      category,
      amountCents,
      sharePct: percentage(amountCents, expenseCents),
    }))
    .sort((a, b) => b.amountCents - a.amountCents);

  return {
    month: monthKey,
    incomeCents,
    expenseCents,
    savedCents,
    committedPct,
    fixedExpenseCents,
    variableExpenseCents,
    byCategory,
    expenseItems,
    incomeTransactions,
  };
}

export interface AvailableBalanceBreakdown {
  initialBalanceCents: number;
  incomesTotalCents: number;
  directOutflowsTotalCents: number;
  invoicePaymentsTotalCents: number;
  totalOutflowsCents: number;
  availableBalanceCents: number;
  incomeItems: Transaction[];
  directOutflowItems: Transaction[];
  invoicePaymentItems: Transaction[];
  excludedCreditExpensesCount: number;
  excludedCreditExpensesCents: number;
}

/**
 * Detalha exatamente todos os valores que compõem o Saldo Total Disponível em conta/carteira:
 * Saldo inicial + todas as receitas - todas as despesas pagas em conta (incluindo pagamentos de fatura).
 */
export function getAvailableBalanceBreakdown(data: UserFinancialData): AvailableBalanceBreakdown {
  const sortNewest = (a: Transaction, b: Transaction) => {
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  };

  const incomeItems = data.transactions
    .filter((t) => t.type === 'income')
    .sort(sortNewest);

  const cashOutflowTransactions = data.transactions
    .filter((t) => t.type === 'expense' && t.paymentMethod !== 'cartao_credito')
    .sort(sortNewest);

  const directOutflowItems = cashOutflowTransactions.filter((t) => !t.isInvoicePayment);
  const invoicePaymentItems = cashOutflowTransactions.filter((t) => Boolean(t.isInvoicePayment));

  const excludedCreditExpenses = data.transactions.filter(
    (t) => t.type === 'expense' && t.paymentMethod === 'cartao_credito'
  );

  const initialBalanceCents = data.profile.initialBalanceCents;
  const incomesTotalCents = sumCents(incomeItems.map((t) => t.amountCents));
  const directOutflowsTotalCents = sumCents(directOutflowItems.map((t) => t.amountCents));
  const invoicePaymentsTotalCents = sumCents(invoicePaymentItems.map((t) => t.amountCents));
  const totalOutflowsCents = directOutflowsTotalCents + invoicePaymentsTotalCents;
  const availableBalanceCents = initialBalanceCents + incomesTotalCents - totalOutflowsCents;

  return {
    initialBalanceCents,
    incomesTotalCents,
    directOutflowsTotalCents,
    invoicePaymentsTotalCents,
    totalOutflowsCents,
    availableBalanceCents,
    incomeItems,
    directOutflowItems,
    invoicePaymentItems,
    excludedCreditExpensesCount: excludedCreditExpenses.length,
    excludedCreditExpensesCents: sumCents(excludedCreditExpenses.map((t) => t.amountCents)),
  };
}

/**
 * Saldo disponível em conta corrente / carteira:
 * Saldo inicial + todas as receitas - todas as despesas pagas em conta (incluindo pagamentos de fatura de cartão).
 */
export function getAvailableBalanceCents(data: UserFinancialData): number {
  return getAvailableBalanceBreakdown(data).availableBalanceCents;
}

export function getTotalInvestedCents(data: UserFinancialData): number {
  return sumCents(data.investments.map((i) => i.investedCents));
}

export function getTotalInvestmentsCurrentCents(data: UserFinancialData): number {
  return sumCents(data.investments.map((i) => i.currentValueCents));
}

export function getTotalDividendsCents(data: UserFinancialData): number {
  return sumCents(
    data.investments.flatMap((asset) =>
      asset.movements.filter((m) => m.type === 'dividendo').map((m) => m.amountCents)
    )
  );
}

/**
 * Patrimônio acumulado = Saldo disponível + Reserva de emergência + Valor atual da carteira de investimentos.
 */
export function getNetWorthCents(data: UserFinancialData): number {
  const available = getAvailableBalanceCents(data);
  const reserve = data.emergencyReserve.currentReserveCents;
  const investmentsCurrent = getTotalInvestmentsCurrentCents(data);
  return available + reserve + investmentsCurrent;
}

export interface MonthlyHistoryPoint {
  month: string;
  label: string;
  incomeCents: number;
  expenseCents: number;
  savedCents: number;
  balanceCents: number;
  netWorthCents: number;
}

/**
 * Gera histórico real mês a mês para gráficos do Dashboard e Relatórios.
 */
export function getMonthlyHistory(
  data: UserFinancialData,
  endMonthKey: string,
  monthsCount = 6
): MonthlyHistoryPoint[] {
  const months = getLastNMonths(endMonthKey, monthsCount);
  const currentNetWorth = getNetWorthCents(data);
  const currentAvailable = getAvailableBalanceCents(data);

  const metricsList = months.map((m) => getMonthMetrics(data, m));

  // Reconstrói saldo e patrimônio retroativamente a partir dos valores atuais e do fluxo mensal real
  const points: MonthlyHistoryPoint[] = [];
  let runningNetWorth = currentNetWorth;
  let runningBalance = currentAvailable;

  // Calcula de trás para frente para ancorar o último mês no valor real atual
  const reversed = [...metricsList].reverse();
  const reconstructed: MonthlyHistoryPoint[] = [];

  for (let idx = 0; idx < reversed.length; idx++) {
    const m = reversed[idx];
    reconstructed.push({
      month: m.month,
      label: formatMonthLabel(m.month, true),
      incomeCents: m.incomeCents,
      expenseCents: m.expenseCents,
      savedCents: m.savedCents,
      balanceCents: runningBalance,
      netWorthCents: runningNetWorth,
    });
    runningBalance -= m.savedCents;
    runningNetWorth -= m.savedCents;
  }

  points.push(...reconstructed.reverse());
  return points;
}

export interface SmartInsight {
  id: string;
  tone: 'positive' | 'warning' | 'danger' | 'info';
  title: string;
  message: string;
}

/**
 * Resumo Inteligente do Dashboard: 100% baseado nos dados reais do usuário.
 */
export function generateDashboardInsights(
  data: UserFinancialData,
  monthKey: string
): SmartInsight[] {
  const current = getMonthMetrics(data, monthKey);
  const prevMonthKey = shiftMonthKey(monthKey, -1);
  const prev = getMonthMetrics(data, prevMonthKey);
  const insights: SmartInsight[] = [];

  if (current.expenseCents === 0 && current.incomeCents === 0) {
    insights.push({
      id: 'empty-month',
      tone: 'info',
      title: 'Comece a registrar suas movimentações',
      message: `Ainda não há receitas ou despesas registradas em ${formatMonthLabel(monthKey)}. Cadastre seus lançamentos para desbloquear análises automáticas e projeções personalizadas.`,
    });
    return insights;
  }

  // 1. Comparação com o mês anterior
  if (prev.expenseCents > 0 && current.expenseCents > 0) {
    const diffCents = current.expenseCents - prev.expenseCents;
    const diffPct = Math.abs(percentage(diffCents, prev.expenseCents));
    if (diffCents < 0) {
      insights.push({
        id: 'mom-less',
        tone: 'positive',
        title: 'Gastos em queda',
        message: `Você gastou ${formatPercent(diffPct, 0)} a menos que no mês passado (${formatBRL(Math.abs(diffCents))} de economia em relação a ${formatMonthLabel(prevMonthKey)}).`,
      });
    } else if (diffCents > 0) {
      insights.push({
        id: 'mom-more',
        tone: diffPct >= 15 ? 'danger' : 'warning',
        title: 'Aumento nos gastos',
        message: `Suas despesas estão ${formatPercent(diffPct, 0)} maiores que em ${formatMonthLabel(prevMonthKey)} (+${formatBRL(diffCents)}). Vale revisar os lançamentos recentes.`,
      });
    }
  }

  // 2. Maior categoria de despesa
  if (current.byCategory.length > 0) {
    const top = current.byCategory[0];
    insights.push({
      id: 'top-category',
      tone: top.sharePct >= 40 ? 'warning' : 'info',
      title: 'Principal destino dos gastos',
      message: `Sua maior despesa neste mês foi ${top.category}, totalizando ${formatBRL(top.amountCents)} (${formatPercent(top.sharePct)} dos gastos).`,
    });
  }

  // 3. Consumo do orçamento mensal
  const budget = data.budgets[monthKey];
  if (budget && budget.overallLimitCents > 0) {
    const usedPct = percentage(current.expenseCents, budget.overallLimitCents);
    if (usedPct > 100) {
      insights.push({
        id: 'budget-over',
        tone: 'danger',
        title: 'Orçamento ultrapassado',
        message: `Você utilizou ${formatPercent(usedPct, 0)} do orçamento mensal planejado (${formatBRL(current.expenseCents)} de ${formatBRL(budget.overallLimitCents)}).`,
      });
    } else if (usedPct >= data.profile.budgetAlertCriticalPct) {
      insights.push({
        id: 'budget-critical',
        tone: 'danger',
        title: 'Orçamento quase no limite',
        message: `Você já utilizou ${formatPercent(usedPct, 0)} do seu orçamento mensal. Restam ${formatBRL(Math.max(0, budget.overallLimitCents - current.expenseCents))} disponíveis.`,
      });
    } else if (usedPct >= data.profile.budgetAlertWarningPct) {
      insights.push({
        id: 'budget-warn',
        tone: 'warning',
        title: 'Atenção ao orçamento',
        message: `Você já utilizou ${formatPercent(usedPct, 0)} do seu orçamento mensal (${formatBRL(budget.overallLimitCents - current.expenseCents)} restantes).`,
      });
    } else {
      insights.push({
        id: 'budget-ok',
        tone: 'positive',
        title: 'Orçamento sob controle',
        message: `Você utilizou ${formatPercent(usedPct, 0)} do seu orçamento mensal. Ainda há ${formatBRL(budget.overallLimitCents - current.expenseCents)} disponíveis.`,
      });
    }
  }

  // 4. Projeção de economia até o final do mês
  if (current.incomeCents > 0) {
    const today = todayISO();
    const isCurrentMonth = monthKey === currentMonthKey();
    const totalDays = daysInMonth(monthKey);
    const elapsedDays = isCurrentMonth ? Math.max(1, Number(today.slice(8, 10))) : totalDays;

    if (isCurrentMonth && elapsedDays < totalDays && current.expenseCents > 0) {
      // Projeta gastos variáveis proporcionalmente mantendo gastos fixos como já conhecidos
      const projectedVariable = Math.round(
        (current.variableExpenseCents / elapsedDays) * totalDays
      );
      const projectedTotalExpense = current.fixedExpenseCents + projectedVariable;
      const projectedSavings = current.incomeCents - projectedTotalExpense;

      if (projectedSavings > 0) {
        insights.push({
          id: 'pace-savings',
          tone: 'positive',
          title: 'Ritmo de economia positivo',
          message: `Se mantiver esse ritmo, poderá economizar cerca de ${formatBRL(projectedSavings)} até o final do mês.`,
        });
      } else {
        insights.push({
          id: 'pace-deficit',
          tone: 'danger',
          title: 'Ritmo acima da renda',
          message: `No ritmo atual de gastos variáveis, o mês pode fechar com déficit estimado de ${formatBRL(Math.abs(projectedSavings))}.`,
        });
      }
    } else if (current.savedCents > 0) {
      insights.push({
        id: 'month-saved',
        tone: 'positive',
        title: 'Saldo positivo no mês',
        message: `Você economizou ${formatBRL(current.savedCents)} (${formatPercent(percentage(current.savedCents, current.incomeCents))} da sua renda do mês).`,
      });
    } else if (current.savedCents < 0) {
      insights.push({
        id: 'month-negative',
        tone: 'danger',
        title: 'Despesas superam receitas',
        message: `Suas despesas excederam as receitas em ${formatBRL(Math.abs(current.savedCents))} neste mês.`,
      });
    }
  }

  return insights.slice(0, 4);
}

/**
 * Estima despesas essenciais mensais reais do usuário para sugerir na Reserva de Emergência.
 */
export function estimateEssentialExpensesCents(
  data: UserFinancialData,
  monthKey: string
): number {
  const current = getMonthMetrics(data, monthKey);
  const essentialCurrent = sumCents(
    current.expenseItems
      .filter((e) => ESSENTIAL_EXPENSE_CATEGORIES.includes(e.category) || e.expenseType === 'fixa')
      .map((e) => e.amountCents)
  );
  if (essentialCurrent > 0) return essentialCurrent;

  const prev = getMonthMetrics(data, shiftMonthKey(monthKey, -1));
  return sumCents(
    prev.expenseItems
      .filter((e) => ESSENTIAL_EXPENSE_CATEGORIES.includes(e.category) || e.expenseType === 'fixa')
      .map((e) => e.amountCents)
  );
}
