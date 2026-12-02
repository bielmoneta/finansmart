import {
  CardPurchaseStatus,
  CreditCard,
  ESSENTIAL_EXPENSE_CATEGORIES,
  InvoicePayment,
  InvoiceStatus,
  Transaction,
  UserFinancialData,
} from '@/types/finance';
import {
  clampDayInMonth,
  computeInvoiceCycleDates,
  currentMonthKey,
  daysBetweenISO,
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
  invoiceMonth: string; // YYYY-MM (mês de referência da fatura)
  purchaseDate: string;
  isPaid: boolean;
  purchaseStatus: CardPurchaseStatus;
  cancelledAt?: string;
  cancelReason?: string;
}

export interface CardInvoiceSummary {
  key: string; // `${cardId}:${referenceMonth}`
  cardId: string;
  cardName: string;
  cardColor: string;
  month: string; // YYYY-MM (mês de referência da fatura)
  closingDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  dueMonth: string; // YYYY-MM (mês em que a fatura vence)
  purchasesTotalCents: number;
  chargesCents: number;
  totalCents: number;
  paidCents: number;
  remainingCents: number;
  overpaidCents: number;
  items: CardInstallmentEntry[];
  cancelledItems: CardInstallmentEntry[];
  payments: InvoicePayment[];
  activePayments: InvoicePayment[];
  status: InvoiceStatus;
  isLocked: boolean;
  paidDate?: string;
}

export interface CardLimitBreakdown {
  cardId: string;
  limitCents: number;
  usedLimitCents: number;
  availableLimitCents: number;
  currentInvoiceRemainingCents: number;
  futureInstallmentsCents: number;
  previousOpenCents: number;
}

export interface CreditCardsOverview {
  totalLimitCents: number;
  totalUsedLimitCents: number;
  totalAvailableLimitCents: number;
  openInvoices: CardInvoiceSummary[];
  openInvoicesTotalCents: number;
  dueSoonInvoices: CardInvoiceSummary[];
  dueSoonTotalCents: number;
  overdueInvoices: CardInvoiceSummary[];
  overdueTotalCents: number;
  periodInvoicePayments: InvoicePayment[];
  periodInvoicePaymentsTotalCents: number;
}

/**
 * Unifica os pagamentos de faturas modernos (`invoicePayments`) com registros legados (`paidInvoices`),
 * preservando integralmente históricos salvos em versões anteriores sem duplicidade.
 */
export function getNormalizedInvoicePayments(data: UserFinancialData): InvoicePayment[] {
  const modern = Array.isArray(data.invoicePayments) ? data.invoicePayments : [];
  const modernKeys = new Set(modern.map((p) => p.invoiceKey));
  const legacyConverted: InvoicePayment[] = [];

  for (const legacy of Object.values(data.paidInvoices || {})) {
    if (!legacy || modernKeys.has(legacy.key) || legacy.amountCents <= 0) continue;
    legacyConverted.push({
      id: `legacy-pay-${legacy.key}`,
      invoiceKey: legacy.key,
      cardId: legacy.cardId,
      referenceMonth: legacy.month,
      amountCents: legacy.amountCents,
      paidDate: legacy.paidDate,
      sourceAccount: 'Conta corrente / Carteira',
      notes: 'Pagamento registrado anteriormente',
      createdAt: `${legacy.paidDate}T12:00:00.000Z`,
    });
  }

  return [...modern, ...legacyConverted].sort((a, b) => {
    const dateCmp = b.paidDate.localeCompare(a.paidDate);
    if (dateCmp !== 0) return dateCmp;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });
}

/**
 * Valida uma tentativa de pagamento de fatura (integral ou parcial).
 * Rejeita valores <= 0, datas inválidas, faturas sem saldo e valores superiores ao saldo em aberto.
 */
export function validateInvoicePayment(
  invoice: CardInvoiceSummary,
  amountCents: number,
  paidDate: string
): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(amountCents) || !Number.isInteger(amountCents) || amountCents <= 0) {
    return { ok: false, error: 'Informe um valor de pagamento positivo maior que R$ 0,00.' };
  }
  if (!paidDate || !/^\d{4}-\d{2}-\d{2}$/.test(paidDate)) {
    return { ok: false, error: 'Informe uma data efetiva de pagamento válida.' };
  }
  if (invoice.totalCents <= 0 || invoice.remainingCents <= 0) {
    return { ok: false, error: 'Esta fatura não possui saldo em aberto para pagamento.' };
  }
  if (amountCents > invoice.remainingCents) {
    return {
      ok: false,
      error: `O valor informado (${formatBRL(amountCents)}) excede o saldo em aberto da fatura (${formatBRL(invoice.remainingCents)}). Registre até o saldo restante.`,
    };
  }
  return { ok: true };
}

/**
 * Gera todas as parcelas das compras no cartão alocadas para um mês de referência (YYYY-MM).
 * Por padrão retorna somente compras ativas (ignorando compras estornadas/canceladas).
 */
export function getCardInstallmentsForMonth(
  data: UserFinancialData,
  monthKey: string,
  cardIdFilter?: string,
  options?: { includeCancelled?: boolean }
): CardInstallmentEntry[] {
  const cardMap = new Map<string, CreditCard>(data.creditCards.map((c) => [c.id, c]));
  const paymentsByKey = new Map<string, number>();
  for (const p of getNormalizedInvoicePayments(data)) {
    if (p.reversedAt) continue;
    paymentsByKey.set(p.invoiceKey, (paymentsByKey.get(p.invoiceKey) || 0) + p.amountCents);
  }

  const entries: CardInstallmentEntry[] = [];

  for (const purchase of data.cardPurchases) {
    if (cardIdFilter && purchase.cardId !== cardIdFilter) continue;
    const purchaseStatus: CardPurchaseStatus = purchase.status || 'ativa';
    if (!options?.includeCancelled && purchaseStatus !== 'ativa') continue;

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
          isPaid: (paymentsByKey.get(key) || 0) > 0 && Boolean(data.paidInvoices[key]),
          purchaseStatus,
          cancelledAt: purchase.cancelledAt,
          cancelReason: purchase.cancelReason,
        });
      }
    }
  }

  return entries.sort((a, b) => b.amountCents - a.amountCents);
}

/**
 * Calcula resumo completo da fatura de um cartão para um mês de referência (YYYY-MM).
 * Respeita snapshots congelados de faturas históricas e separa mês de referência, fechamento e vencimento.
 */
export function getCardInvoiceSummary(
  data: UserFinancialData,
  card: CreditCard,
  monthKey: string,
  todayOverride?: string
): CardInvoiceSummary {
  const allEntries = getCardInstallmentsForMonth(data, monthKey, card.id, {
    includeCancelled: true,
  });
  const items = allEntries.filter((e) => e.purchaseStatus === 'ativa');
  const cancelledItems = allEntries.filter((e) => e.purchaseStatus !== 'ativa');
  const key = `${card.id}:${monthKey}`;

  const snapshot = data.invoiceSnapshots?.[key];
  const computed = computeInvoiceCycleDates(monthKey, card.closingDay, card.dueDay);
  const closingDate = snapshot?.closingDate || computed.closingDate;
  const dueDate = snapshot?.dueDate || computed.dueDate;
  const dueMonth = dueDate.slice(0, 7);

  const purchasesTotalCents = sumCents(items.map((i) => i.amountCents));
  const chargesCents = Math.max(0, snapshot?.chargesCents || 0);
  const totalCents = purchasesTotalCents + chargesCents;

  const payments = getNormalizedInvoicePayments(data).filter((p) => p.invoiceKey === key);
  const activePayments = payments.filter((p) => !p.reversedAt);
  const paidCents = sumCents(activePayments.map((p) => p.amountCents));
  const remainingCents = Math.max(0, totalCents - paidCents);
  const overpaidCents = Math.max(0, paidCents - totalCents);

  const today = todayOverride || todayISO();
  const currentMonth = today.slice(0, 7);

  let status: InvoiceStatus = 'aberta';
  if (totalCents > 0 && remainingCents === 0) {
    status = 'paga';
  } else if (remainingCents > 0 && today > dueDate) {
    status = 'atrasada';
  } else if (paidCents > 0 && remainingCents > 0) {
    status = 'parcialmente_paga';
  } else if (today >= closingDate) {
    status = 'fechada';
  } else if (monthKey > currentMonth) {
    status = 'futura';
  }

  const isLocked = Boolean(snapshot) || activePayments.length > 0 || today >= closingDate;

  const itemsWithPaidFlag = items.map((item) => ({
    ...item,
    isPaid: status === 'paga',
  }));

  return {
    key,
    cardId: card.id,
    cardName: card.name,
    cardColor: card.color,
    month: monthKey,
    closingDate,
    dueDate,
    dueMonth,
    purchasesTotalCents,
    chargesCents,
    totalCents,
    paidCents,
    remainingCents,
    overpaidCents,
    items: itemsWithPaidFlag,
    cancelledItems,
    payments,
    activePayments,
    status,
    isLocked,
    paidDate: activePayments[0]?.paidDate,
  };
}

/**
 * Coleta todos os meses de referência com parcelas ativas ou pagamentos/snapshots para um cartão.
 */
export function getCardRelevantInvoiceMonths(data: UserFinancialData, cardId: string): string[] {
  const months = new Set<string>();

  for (const purchase of data.cardPurchases) {
    if (purchase.cardId !== cardId) continue;
    if ((purchase.status || 'ativa') !== 'ativa') continue;
    for (let i = 0; i < purchase.installments; i++) {
      months.add(shiftMonthKey(purchase.firstInvoiceMonth, i));
    }
  }

  for (const payment of getNormalizedInvoicePayments(data)) {
    if (payment.cardId === cardId && !payment.reversedAt) {
      months.add(payment.referenceMonth);
    }
  }

  return Array.from(months).sort();
}

/**
 * Calcula detalhamento completo do limite de um cartão:
 * - Limite comprometido total (soma dos saldos em aberto em todas as faturas com compras ativas).
 * - Separa saldo da fatura atual, parcelas futuras comprometidas e faturas anteriores em aberto.
 * - Política de pagamento parcial: cada pagamento (integral ou parcial) libera proporcionalmente
 *   o limite disponível pelo valor efetivamente pago.
 */
export function getCardLimitBreakdown(
  data: UserFinancialData,
  card: CreditCard,
  referenceMonth: string,
  todayOverride?: string
): CardLimitBreakdown {
  const months = getCardRelevantInvoiceMonths(data, card.id);
  let usedLimitCents = 0;
  let currentInvoiceRemainingCents = 0;
  let futureInstallmentsCents = 0;
  let previousOpenCents = 0;

  for (const m of months) {
    const summary = getCardInvoiceSummary(data, card, m, todayOverride);
    const open = summary.remainingCents;
    if (open <= 0) continue;
    usedLimitCents += open;
    if (m === referenceMonth) {
      currentInvoiceRemainingCents += open;
    } else if (m > referenceMonth) {
      futureInstallmentsCents += open;
    } else {
      previousOpenCents += open;
    }
  }

  return {
    cardId: card.id,
    limitCents: card.limitCents,
    usedLimitCents,
    availableLimitCents: Math.max(0, card.limitCents - usedLimitCents),
    currentInvoiceRemainingCents,
    futureInstallmentsCents,
    previousOpenCents,
  };
}

/**
 * Calcula o limite atualmente comprometido em um cartão (considerando pagamentos integrais, parciais e estornos).
 */
export function getCardUsedLimitCents(
  data: UserFinancialData,
  cardId: string,
  todayOverride?: string
): number {
  const card = data.creditCards.find((c) => c.id === cardId);
  if (!card) return 0;
  return getCardLimitBreakdown(data, card, (todayOverride || todayISO()).slice(0, 7), todayOverride)
    .usedLimitCents;
}

/**
 * Consolida a visão gerencial de cartões e faturas para Dashboard e Relatórios,
 * mantendo pagamentos de faturas estritamente separados das despesas de consumo.
 */
export function getCreditCardsOverview(
  data: UserFinancialData,
  periodMonths: string[],
  todayOverride?: string
): CreditCardsOverview {
  const today = todayOverride || todayISO();
  const currentMonth = today.slice(0, 7);
  const periodSet = new Set(periodMonths);

  let totalLimitCents = 0;
  let totalUsedLimitCents = 0;
  let totalAvailableLimitCents = 0;
  const openInvoices: CardInvoiceSummary[] = [];

  for (const card of data.creditCards) {
    const breakdown = getCardLimitBreakdown(data, card, currentMonth, today);
    const isActive = (card.status || 'ativo') === 'ativo';
    if (isActive) {
      totalLimitCents += breakdown.limitCents;
      totalAvailableLimitCents += breakdown.availableLimitCents;
    }
    totalUsedLimitCents += breakdown.usedLimitCents;

    const months = getCardRelevantInvoiceMonths(data, card.id);
    for (const m of months) {
      const inv = getCardInvoiceSummary(data, card, m, today);
      if (inv.remainingCents > 0) {
        openInvoices.push(inv);
      }
    }
  }

  openInvoices.sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const overdueInvoices = openInvoices.filter((inv) => inv.status === 'atrasada');
  const dueSoonInvoices = openInvoices.filter((inv) => {
    if (inv.status === 'atrasada') return false;
    const diff = daysBetweenISO(today, inv.dueDate);
    return diff >= 0 && diff <= 7;
  });

  const periodInvoicePayments = getNormalizedInvoicePayments(data).filter(
    (p) => !p.reversedAt && periodSet.has(p.paidDate.slice(0, 7))
  );

  return {
    totalLimitCents,
    totalUsedLimitCents,
    totalAvailableLimitCents,
    openInvoices,
    openInvoicesTotalCents: sumCents(openInvoices.map((i) => i.remainingCents)),
    dueSoonInvoices,
    dueSoonTotalCents: sumCents(dueSoonInvoices.map((i) => i.remainingCents)),
    overdueInvoices,
    overdueTotalCents: sumCents(overdueInvoices.map((i) => i.remainingCents)),
    periodInvoicePayments,
    periodInvoicePaymentsTotalCents: sumCents(periodInvoicePayments.map((p) => p.amountCents)),
  };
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
