import {
  CardPurchaseStatus,
  CreditCard,
  InvoiceCycleSnapshot,
  InvoicePayment,
  InvoiceStatus,
  Transaction,
  UserFinancialData,
} from '@/types/finance';
import {
  getCardInvoiceSummary,
  getCardRelevantInvoiceMonths,
  getNormalizedInvoicePayments,
  validateInvoicePayment,
} from './analytics';
import { formatMonthLabel, shiftMonthKey, todayISO } from './date';
import { sumCents } from './money';

/**
 * Atualiza um cartão preservando o histórico de faturas fechadas, pagas ou anteriores:
 * antes de alterar `closingDay` ou `dueDay`, congela automaticamente snapshots das faturas históricas
 * para que a nova configuração afete apenas ciclos futuros ainda abertos.
 */
export function applyCardUpdatePreservingHistory(
  data: UserFinancialData,
  cardId: string,
  patch: Partial<CreditCard>,
  todayOverride?: string
): UserFinancialData {
  const existing = data.creditCards.find((c) => c.id === cardId);
  if (!existing) return data;

  const today = todayOverride || todayISO();
  const currentMonth = today.slice(0, 7);
  const cycleChanged =
    (patch.closingDay !== undefined && patch.closingDay !== existing.closingDay) ||
    (patch.dueDay !== undefined && patch.dueDay !== existing.dueDay);

  const nextSnapshots: Record<string, InvoiceCycleSnapshot> = {
    ...(data.invoiceSnapshots || {}),
  };

  if (cycleChanged) {
    const candidateMonths = new Set<string>(getCardRelevantInvoiceMonths(data, cardId));
    candidateMonths.add(currentMonth);
    candidateMonths.add(shiftMonthKey(currentMonth, -1));

    for (const m of candidateMonths) {
      const key = `${cardId}:${m}`;
      if (nextSnapshots[key]) continue;

      const summary = getCardInvoiceSummary(data, existing, m, today);
      const isHistorical =
        today >= summary.closingDate ||
        summary.activePayments.length > 0 ||
        (m < currentMonth && summary.totalCents > 0);

      if (isHistorical) {
        nextSnapshots[key] = {
          key,
          cardId,
          referenceMonth: m,
          closingDay: existing.closingDay,
          dueDay: existing.dueDay,
          closingDate: summary.closingDate,
          dueDate: summary.dueDate,
          chargesCents: summary.chargesCents,
          lockedAt: new Date().toISOString(),
        };
      }
    }
  }

  return {
    ...data,
    creditCards: data.creditCards.map((c) => (c.id === cardId ? { ...c, ...patch } : c)),
    invoiceSnapshots: nextSnapshots,
  };
}

export interface RegisterInvoicePaymentParams {
  cardId: string;
  referenceMonth: string; // YYYY-MM
  amountCents: number;
  paidDate: string; // YYYY-MM-DD
  sourceAccount?: string;
  notes?: string;
}

export type RegisterInvoicePaymentResult =
  | {
      ok: true;
      data: UserFinancialData;
      payment: InvoicePayment;
      newStatus: InvoiceStatus;
      remainingCents: number;
    }
  | { ok: false; error: string };

/**
 * Registra pagamento integral ou parcial de uma fatura de cartão.
 * - Valida valor positivo, data válida e impede pagamento acima do saldo em aberto.
 * - Reduz saldo em conta via transação marcada com `isInvoicePayment: true` (nunca duplicada em despesas de consumo).
 * - Congela snapshot das datas de fechamento e vencimento da fatura.
 */
export function applyInvoicePayment(
  data: UserFinancialData,
  params: RegisterInvoicePaymentParams,
  generateIdFn: (prefix: string) => string,
  todayOverride?: string
): RegisterInvoicePaymentResult {
  const card = data.creditCards.find((c) => c.id === params.cardId);
  if (!card) {
    return { ok: false, error: 'Cartão de crédito não encontrado.' };
  }

  const today = todayOverride || todayISO();
  const invoice = getCardInvoiceSummary(data, card, params.referenceMonth, today);
  const validation = validateInvoicePayment(invoice, params.amountCents, params.paidDate);
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  const key = invoice.key;
  const nowIso = new Date().toISOString();
  const sourceAccount = (params.sourceAccount || card.defaultPaymentAccount || 'Conta corrente / Carteira').trim();
  const cleanNotes = (params.notes || '').trim().slice(0, 300);

  // Materializa pagamentos legados dessa fatura (se existirem) para manter histórico único
  const existingModern = Array.isArray(data.invoicePayments) ? [...data.invoicePayments] : [];
  const hasModernForKey = existingModern.some((p) => p.invoiceKey === key);
  if (!hasModernForKey && data.paidInvoices[key]) {
    const legacy = data.paidInvoices[key];
    existingModern.push({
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

  const txId = generateIdFn('tx');
  const paymentId = generateIdFn('invpay');

  const payment: InvoicePayment = {
    id: paymentId,
    invoiceKey: key,
    cardId: card.id,
    referenceMonth: params.referenceMonth,
    amountCents: params.amountCents,
    paidDate: params.paidDate,
    sourceAccount,
    notes: cleanNotes || undefined,
    linkedTransactionId: txId,
    createdAt: nowIso,
  };

  const refLabel = formatMonthLabel(params.referenceMonth);
  const paymentTx: Transaction = {
    id: txId,
    type: 'expense',
    description: `Pagamento Fatura ${card.name} (Ref. ${refLabel})`,
    amountCents: params.amountCents,
    category: 'Contas e serviços',
    date: params.paidDate,
    recurrence: 'unica',
    paymentMethod: 'pix',
    expenseType: 'fixa',
    notes: cleanNotes
      ? `${cleanNotes} • Quitação de fatura (${sourceAccount}) — não duplicada nas despesas de consumo.`
      : `Quitação de fatura (${sourceAccount}) — não duplicada nas despesas de consumo.`,
    isInvoicePayment: true,
    linkedInvoiceKey: key,
    createdAt: nowIso,
  };

  const nextSnapshots: Record<string, InvoiceCycleSnapshot> = {
    ...(data.invoiceSnapshots || {}),
  };
  if (!nextSnapshots[key]) {
    nextSnapshots[key] = {
      key,
      cardId: card.id,
      referenceMonth: params.referenceMonth,
      closingDay: card.closingDay,
      dueDay: card.dueDay,
      closingDate: invoice.closingDate,
      dueDate: invoice.dueDate,
      chargesCents: invoice.chargesCents,
      lockedAt: nowIso,
    };
  }

  const nextInvoicePayments = [payment, ...existingModern];
  const activePaidForKey = sumCents(
    nextInvoicePayments
      .filter((p) => p.invoiceKey === key && !p.reversedAt)
      .map((p) => p.amountCents)
  );
  const remainingCents = Math.max(0, invoice.totalCents - activePaidForKey);

  const nextPaidInvoices = { ...(data.paidInvoices || {}) };
  if (remainingCents === 0) {
    nextPaidInvoices[key] = {
      key,
      cardId: card.id,
      month: params.referenceMonth,
      paidDate: params.paidDate,
      amountCents: activePaidForKey,
    };
  } else {
    delete nextPaidInvoices[key];
  }

  const nextData: UserFinancialData = {
    ...data,
    invoicePayments: nextInvoicePayments,
    invoiceSnapshots: nextSnapshots,
    paidInvoices: nextPaidInvoices,
    transactions: [paymentTx, ...data.transactions],
  };

  const updatedSummary = getCardInvoiceSummary(nextData, card, params.referenceMonth, today);

  return {
    ok: true,
    data: nextData,
    payment,
    newStatus: updatedSummary.status,
    remainingCents: updatedSummary.remainingCents,
  };
}

/**
 * Estorna um pagamento de fatura preservando o histórico (marca `reversedAt`)
 * e remove apenas a saída de caixa correspondente para recompor o saldo em conta e o limite.
 */
export function applyInvoicePaymentReversal(
  data: UserFinancialData,
  paymentId: string,
  reason = 'Estorno solicitado pelo usuário'
): UserFinancialData {
  const allNormalized = getNormalizedInvoicePayments(data);
  const target = allNormalized.find((p) => p.id === paymentId);
  if (!target || target.reversedAt) return data;

  const nowIso = new Date().toISOString();
  const baseList = Array.isArray(data.invoicePayments) ? [...data.invoicePayments] : [];
  const existsInModern = baseList.some((p) => p.id === paymentId);

  const nextInvoicePayments = existsInModern
    ? baseList.map((p) =>
        p.id === paymentId ? { ...p, reversedAt: nowIso, reversalReason: reason } : p
      )
    : [{ ...target, reversedAt: nowIso, reversalReason: reason }, ...baseList];

  const nextTransactions = data.transactions.filter((t) => {
    if (target.linkedTransactionId) {
      return t.id !== target.linkedTransactionId;
    }
    return !(t.isInvoicePayment && t.linkedInvoiceKey === target.invoiceKey);
  });

  const nextPaidInvoices = { ...(data.paidInvoices || {}) };
  const card = data.creditCards.find((c) => c.id === target.cardId);
  const tempData: UserFinancialData = {
    ...data,
    invoicePayments: nextInvoicePayments,
    transactions: nextTransactions,
    paidInvoices: nextPaidInvoices,
  };

  if (card) {
    const refreshed = getCardInvoiceSummary(tempData, card, target.referenceMonth);
    if (refreshed.remainingCents > 0) {
      delete nextPaidInvoices[target.invoiceKey];
    }
  } else {
    delete nextPaidInvoices[target.invoiceKey];
  }

  return {
    ...tempData,
    paidInvoices: nextPaidInvoices,
  };
}

/**
 * Estorna ou cancela uma compra no cartão preservando integralmente o histórico (sem apagar o registro).
 * Compras canceladas/estornadas deixam imediatamente de compor faturas, relatórios e limite utilizado.
 */
export function applyCardPurchaseCancellation(
  data: UserFinancialData,
  purchaseId: string,
  status: Extract<CardPurchaseStatus, 'cancelada' | 'estornada'> = 'estornada',
  reason = ''
): UserFinancialData {
  const nowIso = new Date().toISOString();
  return {
    ...data,
    cardPurchases: data.cardPurchases.map((p) =>
      p.id === purchaseId
        ? {
            ...p,
            status,
            cancelledAt: nowIso,
            cancelReason: reason.trim().slice(0, 200) || undefined,
          }
        : p
    ),
  };
}
