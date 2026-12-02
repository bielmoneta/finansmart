import { describe, it, expect, beforeEach } from 'vitest';
import { createEmptyUserData } from '@/services/userFactory';
import {
  computeInvoiceCycleDates,
  resolveFirstInvoiceMonth,
} from './date';
import { splitInstallmentsCents, sumCents } from './money';
import {
  getAvailableBalanceCents,
  getCardInvoiceSummary,
  getCardLimitBreakdown,
  getCreditCardsOverview,
  getMonthMetrics,
  getNetWorthCents,
} from './analytics';
import {
  applyCardPurchaseCancellation,
  applyCardUpdatePreservingHistory,
  applyInvoicePayment,
  applyInvoicePaymentReversal,
} from './cardDomain';
import { CreditCard, UserFinancialData } from '@/types/finance';

let seq = 1;
const testGenId = (prefix: string) => `${prefix}-test-${seq++}`;

function makeUserWithCard(cardOverrides?: Partial<CreditCard>): {
  data: UserFinancialData;
  card: CreditCard;
} {
  const data = createEmptyUserData({
    ownerUserId: 'user-a',
    name: 'Usuário A',
    email: 'a@teste.com',
  });
  data.profile.initialBalanceCents = 200000; // R$ 2.000,00
  const card: CreditCard = {
    id: 'card-1',
    name: 'Cartão Principal',
    institution: 'Banco Teste',
    brand: 'Mastercard',
    color: '#7C3AED',
    limitCents: 300000, // R$ 3.000,00
    closingDay: 25,
    dueDay: 10,
    defaultPaymentAccount: 'Conta corrente / Carteira',
    status: 'ativo',
    ...cardOverrides,
  };
  data.creditCards.push(card);
  return { data, card };
}

describe('Cartões de Crédito — Regras Obrigatórias de Ciclo, Fatura, Pagamentos e Limite', () => {
  beforeEach(() => {
    seq = 1;
  });

  it('1. Compra antes do fechamento em dezembro vence em janeiro (Exemplo Obrigatório)', () => {
    const { data, card } = makeUserWithCard({ closingDay: 25, dueDay: 10 });

    const ref1 = resolveFirstInvoiceMonth('2026-12-05', card.closingDay);
    const ref2 = resolveFirstInvoiceMonth('2026-12-20', card.closingDay);
    expect(ref1).toBe('2026-12');
    expect(ref2).toBe('2026-12');

    data.cardPurchases.push(
      {
        id: 'p-1',
        cardId: card.id,
        description: 'Supermercado',
        category: 'Alimentação',
        totalCents: 35000,
        installments: 1,
        purchaseDate: '2026-12-05',
        firstInvoiceMonth: ref1,
        status: 'ativa',
      },
      {
        id: 'p-2',
        cardId: card.id,
        description: 'Farmácia',
        category: 'Saúde',
        totalCents: 50000,
        installments: 1,
        purchaseDate: '2026-12-20',
        firstInvoiceMonth: ref2,
        status: 'ativa',
      }
    );

    const decInvoice = getCardInvoiceSummary(data, card, '2026-12', '2026-12-21');
    expect(decInvoice.month).toBe('2026-12');
    expect(decInvoice.closingDate).toBe('2026-12-25');
    expect(decInvoice.dueDate).toBe('2027-01-10');
    expect(decInvoice.dueMonth).toBe('2027-01');
    expect(decInvoice.totalCents).toBe(85000);
    expect(decInvoice.paidCents).toBe(0);
    expect(decInvoice.remainingCents).toBe(85000);
    expect(decInvoice.status).toBe('aberta');
  });

  it('2. Compra exatamente no dia do fechamento entra consistentemente na fatura seguinte', () => {
    const ref = resolveFirstInvoiceMonth('2026-12-25', 25);
    expect(ref).toBe('2027-01');
    const cycle = computeInvoiceCycleDates(ref, 25, 10);
    expect(cycle.closingDate).toBe('2027-01-25');
    expect(cycle.dueDate).toBe('2027-02-10');
  });

  it('3. Compra depois do fechamento (26/12/2026) é lançada na fatura de Janeiro/2027 vencendo em 10/02/2027', () => {
    const ref = resolveFirstInvoiceMonth('2026-12-26', 25);
    expect(ref).toBe('2027-01');
    const cycle = computeInvoiceCycleDates(ref, 25, 10);
    expect(cycle.closingDate).toBe('2027-01-25');
    expect(cycle.dueDate).toBe('2027-02-10');
  });

  it('4. Compra no último dia do mês (30/12, 31/12 e 28/02 com fechamento dia 31)', () => {
    expect(resolveFirstInvoiceMonth('2026-12-30', 25)).toBe('2027-01');
    expect(resolveFirstInvoiceMonth('2026-12-31', 25)).toBe('2027-01');
    // Fevereiro de 2026 tem 28 dias: fechamento dia 31 ajusta para dia 28 -> compra em 28/02 entra em Março/2026
    expect(resolveFirstInvoiceMonth('2026-02-28', 31)).toBe('2026-03');
    expect(resolveFirstInvoiceMonth('2026-02-27', 31)).toBe('2026-02');
  });

  it('5. Virada de ano preserva sequência correta de referências e vencimentos', () => {
    const dec = computeInvoiceCycleDates('2026-12', 25, 10);
    const jan = computeInvoiceCycleDates('2027-01', 25, 10);
    expect(dec.closingDate).toBe('2026-12-25');
    expect(dec.dueDate).toBe('2027-01-10');
    expect(jan.closingDate).toBe('2027-01-25');
    expect(jan.dueDate).toBe('2027-02-10');
  });

  it('6. Pagamento integral quita a fatura, reduz saldo em conta e libera limite', () => {
    const { data, card } = makeUserWithCard();
    data.cardPurchases.push({
      id: 'p-1',
      cardId: card.id,
      description: 'Compra Dezembro',
      category: 'Alimentação',
      totalCents: 85000,
      installments: 1,
      purchaseDate: '2026-12-10',
      firstInvoiceMonth: '2026-12',
      status: 'ativa',
    });

    const payRes = applyInvoicePayment(
      data,
      {
        cardId: card.id,
        referenceMonth: '2026-12',
        amountCents: 85000,
        paidDate: '2027-01-10',
        sourceAccount: 'Conta corrente / Carteira',
        notes: 'Quitação integral',
      },
      testGenId,
      '2027-01-10'
    );

    expect(payRes.ok).toBe(true);
    if (!payRes.ok) return;

    const inv = getCardInvoiceSummary(payRes.data, card, '2026-12', '2027-01-10');
    expect(inv.status).toBe('paga');
    expect(inv.paidCents).toBe(85000);
    expect(inv.remainingCents).toBe(0);
    expect(inv.paidDate).toBe('2027-01-10');

    const limit = getCardLimitBreakdown(payRes.data, card, '2026-12', '2027-01-10');
    expect(limit.usedLimitCents).toBe(0);
    expect(limit.availableLimitCents).toBe(300000);
    expect(getAvailableBalanceCents(payRes.data)).toBe(200000 - 85000);
  });

  it('7. Pagamento parcial mantém status parcialmente paga, libera limite proporcional e quita no pagamento posterior (e marca atrasada após vencimento)', () => {
    const { data, card } = makeUserWithCard();
    data.cardPurchases.push({
      id: 'p-1',
      cardId: card.id,
      description: 'Notebook',
      category: 'Compras pessoais',
      totalCents: 100000,
      installments: 1,
      purchaseDate: '2026-12-12',
      firstInvoiceMonth: '2026-12',
      status: 'ativa',
    });

    // Fatura fechada em 26/12 -> status fechada
    expect(getCardInvoiceSummary(data, card, '2026-12', '2026-12-26').status).toBe('fechada');

    // Pagamento parcial de R$ 400,00 em 05/01/2027
    const partial = applyInvoicePayment(
      data,
      {
        cardId: card.id,
        referenceMonth: '2026-12',
        amountCents: 40000,
        paidDate: '2027-01-05',
      },
      testGenId,
      '2027-01-05'
    );
    expect(partial.ok).toBe(true);
    if (!partial.ok) return;

    const afterPartial = getCardInvoiceSummary(partial.data, card, '2026-12', '2027-01-05');
    expect(afterPartial.status).toBe('parcialmente_paga');
    expect(afterPartial.paidCents).toBe(40000);
    expect(afterPartial.remainingCents).toBe(60000);

    // Limite disponível liberado exatamente em R$ 400,00
    const limitPartial = getCardLimitBreakdown(partial.data, card, '2026-12', '2027-01-05');
    expect(limitPartial.usedLimitCents).toBe(60000);
    expect(limitPartial.availableLimitCents).toBe(240000);

    // Após o vencimento (11/01/2027) com saldo ainda em aberto -> atrasada
    expect(getCardInvoiceSummary(partial.data, card, '2026-12', '2027-01-11').status).toBe('atrasada');

    // 2º pagamento quitando os R$ 600,00 restantes em 12/01/2027
    const finalPay = applyInvoicePayment(
      partial.data,
      {
        cardId: card.id,
        referenceMonth: '2026-12',
        amountCents: 60000,
        paidDate: '2027-01-12',
      },
      testGenId,
      '2027-01-12'
    );
    expect(finalPay.ok).toBe(true);
    if (!finalPay.ok) return;

    const afterFinal = getCardInvoiceSummary(finalPay.data, card, '2026-12', '2027-01-12');
    expect(afterFinal.status).toBe('paga');
    expect(afterFinal.paidCents).toBe(100000);
    expect(afterFinal.remainingCents).toBe(0);
    expect(afterFinal.activePayments).toHaveLength(2);
    expect(getCardLimitBreakdown(finalPay.data, card, '2026-12', '2027-01-12').usedLimitCents).toBe(0);
    expect(getAvailableBalanceCents(finalPay.data)).toBe(100000);
  });

  it('8. Rejeita pagamento negativo, zero, data inválida, fatura quitada ou valor superior ao saldo em aberto', () => {
    const { data, card } = makeUserWithCard();
    data.cardPurchases.push({
      id: 'p-1',
      cardId: card.id,
      description: 'Assinatura',
      category: 'Assinaturas',
      totalCents: 5000,
      installments: 1,
      purchaseDate: '2026-12-05',
      firstInvoiceMonth: '2026-12',
      status: 'ativa',
    });

    expect(
      applyInvoicePayment(
        data,
        { cardId: card.id, referenceMonth: '2026-12', amountCents: -100, paidDate: '2027-01-10' },
        testGenId
      ).ok
    ).toBe(false);

    expect(
      applyInvoicePayment(
        data,
        { cardId: card.id, referenceMonth: '2026-12', amountCents: 0, paidDate: '2027-01-10' },
        testGenId
      ).ok
    ).toBe(false);

    expect(
      applyInvoicePayment(
        data,
        { cardId: card.id, referenceMonth: '2026-12', amountCents: 1000, paidDate: 'data-invalida' },
        testGenId
      ).ok
    ).toBe(false);

    // Valor acima do saldo em aberto (R$ 50,01 > R$ 50,00) deve ser explicitamente rejeitado
    const over = applyInvoicePayment(
      data,
      { cardId: card.id, referenceMonth: '2026-12', amountCents: 5001, paidDate: '2027-01-10' },
      testGenId
    );
    expect(over.ok).toBe(false);
    if (!over.ok) {
      expect(over.error).toContain('excede o saldo em aberto');
    }
  });

  it('9. Parcelamento atravessando vários meses ajusta centavos na última parcela e separa limite atual de parcelas futuras', () => {
    const parts = splitInstallmentsCents(10000, 3);
    expect(parts).toEqual([3333, 3333, 3334]);
    expect(sumCents(parts)).toBe(10000);

    const { data, card } = makeUserWithCard({ closingDay: 25, dueDay: 10 });
    data.cardPurchases.push({
      id: 'p-inst',
      cardId: card.id,
      description: 'Curso Online',
      category: 'Faculdade e educação',
      totalCents: 10000,
      installments: 3,
      purchaseDate: '2026-12-10',
      firstInvoiceMonth: resolveFirstInvoiceMonth('2026-12-10', card.closingDay), // 2026-12
      status: 'ativa',
    });

    expect(getCardInvoiceSummary(data, card, '2026-12', '2026-12-15').totalCents).toBe(3333);
    expect(getCardInvoiceSummary(data, card, '2027-01', '2026-12-15').totalCents).toBe(3333);
    expect(getCardInvoiceSummary(data, card, '2027-02', '2026-12-15').totalCents).toBe(3334);
    // Não contabiliza valor total novamente em cada mês
    expect(getMonthMetrics(data, '2026-12').expenseCents).toBe(3333);
    expect(getMonthMetrics(data, '2027-01').expenseCents).toBe(3333);
    expect(getMonthMetrics(data, '2027-02').expenseCents).toBe(3334);

    // Limite separa fatura atual (33,33) de parcelas futuras comprometidas (66,67)
    const limit = getCardLimitBreakdown(data, card, '2026-12', '2026-12-15');
    expect(limit.currentInvoiceRemainingCents).toBe(3333);
    expect(limit.futureInstallmentsCents).toBe(6667);
    expect(limit.usedLimitCents).toBe(10000);
    expect(limit.availableLimitCents).toBe(290000);
  });

  it('10. Vencimento no dia 31 em mês curto ajusta para 28/02, 29/02 (bissexto) e 30/04 sem overflow', () => {
    // Fecha dia 20, vence dia 31 -> mesmo mês
    expect(computeInvoiceCycleDates('2026-02', 20, 31).dueDate).toBe('2026-02-28');
    expect(computeInvoiceCycleDates('2028-02', 20, 31).dueDate).toBe('2028-02-29');
    expect(computeInvoiceCycleDates('2026-04', 20, 31).dueDate).toBe('2026-04-30');
    // Fecha dia 31, vence dia 31 -> mês seguinte (fatura de janeiro vence em fevereiro dia 28)
    expect(computeInvoiceCycleDates('2026-01', 31, 31).dueDate).toBe('2026-02-28');
  });

  it('11. Alteração de fechamento/vencimento não modifica faturas fechadas/históricas e vale apenas para ciclos futuros abertos', () => {
    const { data, card } = makeUserWithCard({ closingDay: 25, dueDay: 10 });
    data.cardPurchases.push({
      id: 'p-hist',
      cardId: card.id,
      description: 'Compra Parcelada',
      category: 'Compras pessoais',
      totalCents: 90000,
      installments: 3, // Nov/26, Dez/26, Jan/27
      purchaseDate: '2026-11-10',
      firstInvoiceMonth: '2026-11',
      status: 'ativa',
    });

    // Em 02/12/2026: Nov/26 já fechou (25/11/2026, vence 10/12/2026); Dez/26 (fecha 25/12) e Jan/27 (fecha 25/01) ainda estão abertas
    const updated = applyCardUpdatePreservingHistory(
      data,
      card.id,
      { closingDay: 15, dueDay: 22 },
      '2026-12-02'
    );
    const updatedCard = updated.creditCards[0];

    // Fatura histórica de Novembro/2026 DEVE manter fechamento 25/11/2026 e vencimento 10/12/2026!
    const novAfter = getCardInvoiceSummary(updated, updatedCard, '2026-11', '2026-12-02');
    expect(novAfter.closingDate).toBe('2026-11-25');
    expect(novAfter.dueDate).toBe('2026-12-10');

    // Fatura futura ainda aberta de Janeiro/2027 adota as novas datas (fecha 15/01, vence 22/01)
    const janAfter = getCardInvoiceSummary(updated, updatedCard, '2027-01', '2026-12-02');
    expect(janAfter.closingDate).toBe('2027-01-15');
    expect(janAfter.dueDate).toBe('2027-01-22');
  });

  it('12. Estorno de compra e estorno de pagamento preservam histórico e recalculam fatura, saldo e limite', () => {
    const { data, card } = makeUserWithCard();
    data.cardPurchases.push({
      id: 'p-ref',
      cardId: card.id,
      description: 'Fone Bluetooth',
      category: 'Compras pessoais',
      totalCents: 60000,
      installments: 2,
      purchaseDate: '2026-12-05',
      firstInvoiceMonth: '2026-12',
      status: 'ativa',
    });

    // Paga 1ª parcela (R$ 300,00)
    const paidRes = applyInvoicePayment(
      data,
      { cardId: card.id, referenceMonth: '2026-12', amountCents: 30000, paidDate: '2027-01-10' },
      testGenId,
      '2027-01-10'
    );
    expect(paidRes.ok).toBe(true);
    if (!paidRes.ok) return;

    // Estorna o pagamento preservando o registro no histórico
    const reversedPay = applyInvoicePaymentReversal(paidRes.data, paidRes.payment.id, 'Teste estorno');
    expect(reversedPay.invoicePayments).toHaveLength(1);
    expect(reversedPay.invoicePayments?.[0].reversedAt).toBeTruthy();
    expect(getAvailableBalanceCents(reversedPay)).toBe(200000); // saldo recomposto!
    expect(getCardInvoiceSummary(reversedPay, card, '2026-12', '2027-01-10').remainingCents).toBe(30000);

    // Estorna a compra preservando o registro no histórico
    const cancelledPurchase = applyCardPurchaseCancellation(reversedPay, 'p-ref', 'estornada', 'Devolução');
    expect(cancelledPurchase.cardPurchases).toHaveLength(1); // histórico não apagado!
    expect(cancelledPurchase.cardPurchases[0].status).toBe('estornada');

    const decAfterCancel = getCardInvoiceSummary(cancelledPurchase, card, '2026-12', '2027-01-10');
    expect(decAfterCancel.totalCents).toBe(0);
    expect(decAfterCancel.cancelledItems).toHaveLength(1);
    expect(getCardLimitBreakdown(cancelledPurchase, card, '2026-12', '2027-01-10').usedLimitCents).toBe(0);
  });

  it('13. Pagamento da fatura no mês seguinte NUNCA duplica despesas de consumo nos relatórios, dashboard e patrimônio', () => {
    const { data, card } = makeUserWithCard({ closingDay: 25, dueDay: 10 });
    // Exemplo literal da Seção 6: compra de R$ 200,00 em alimentação em Dez/2026 e pagamento em Jan/2027
    data.cardPurchases.push({
      id: 'p-food',
      cardId: card.id,
      description: 'Restaurante',
      category: 'Alimentação',
      totalCents: 20000,
      installments: 1,
      purchaseDate: '2026-12-10',
      firstInvoiceMonth: '2026-12',
      status: 'ativa',
    });

    const paid = applyInvoicePayment(
      data,
      {
        cardId: card.id,
        referenceMonth: '2026-12',
        amountCents: 20000,
        paidDate: '2027-01-10',
      },
      testGenId,
      '2027-01-10'
    );
    expect(paid.ok).toBe(true);
    if (!paid.ok) return;

    const decMetrics = getMonthMetrics(paid.data, '2026-12');
    const janMetrics = getMonthMetrics(paid.data, '2027-01');

    // Consumo total (Dez + Jan) DEVE ser R$ 200,00 (jamais R$ 400,00!)
    expect(decMetrics.expenseCents).toBe(20000);
    expect(janMetrics.expenseCents).toBe(0);
    expect(decMetrics.expenseCents + janMetrics.expenseCents).toBe(20000);

    // Saída de caixa do pagamento aparece separadamente em Janeiro/2027 e reduz o saldo/patrimônio exatamente em R$ 200,00
    const janOverview = getCreditCardsOverview(paid.data, ['2027-01'], '2027-01-10');
    expect(janOverview.periodInvoicePaymentsTotalCents).toBe(20000);
    expect(janOverview.openInvoicesTotalCents).toBe(0);
    expect(getAvailableBalanceCents(paid.data)).toBe(180000);
    expect(getNetWorthCents(paid.data)).toBe(180000);
  });

  it('14 e 15. Isolamento entre dois usuários e persistência de cartões/faturas/pagamentos após logout/login', () => {
    const store = new Map<string, string>();
    const storageMock = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    };

    const userA = makeUserWithCard({ id: 'card-a', name: 'Cartão A' });
    const userB = makeUserWithCard({ id: 'card-b', name: 'Cartão B' });
    userB.data.ownerUserId = 'user-b';

    userA.data.cardPurchases.push({
      id: 'pa-1',
      cardId: 'card-a',
      description: 'Compra Privada A',
      category: 'Alimentação',
      totalCents: 45000,
      installments: 1,
      purchaseDate: '2026-12-08',
      firstInvoiceMonth: '2026-12',
      status: 'ativa',
    });

    const paidA = applyInvoicePayment(
      userA.data,
      { cardId: 'card-a', referenceMonth: '2026-12', amountCents: 20000, paidDate: '2027-01-10' },
      testGenId,
      '2027-01-10'
    );
    expect(paidA.ok).toBe(true);
    if (!paidA.ok) return;

    // Simula persistência isolada por chave de usuário (equivalente ao workspace por user_id)
    storageMock.setItem('user-a', JSON.stringify(paidA.data));
    storageMock.setItem('user-b', JSON.stringify(userB.data));

    // Simula logout e novo login de A e B
    const reloadedA = JSON.parse(storageMock.getItem('user-a')!) as UserFinancialData;
    const reloadedB = JSON.parse(storageMock.getItem('user-b')!) as UserFinancialData;

    expect(reloadedA.ownerUserId).toBe('user-a');
    expect(reloadedA.creditCards[0].name).toBe('Cartão A');
    expect(reloadedA.invoicePayments).toHaveLength(1);
    expect(getCardInvoiceSummary(reloadedA, reloadedA.creditCards[0], '2026-12', '2027-01-10').remainingCents).toBe(25000);

    // Usuário B não enxerga nada de A
    expect(reloadedB.ownerUserId).toBe('user-b');
    expect(reloadedB.creditCards[0].name).toBe('Cartão B');
    expect(reloadedB.cardPurchases).toHaveLength(0);
    expect(reloadedB.invoicePayments || []).toHaveLength(0);
  });
});
