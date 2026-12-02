import { describe, it, expect } from 'vitest';
import {
  calculateCompoundInterest,
  formatBRL,
  parseBRLToCents,
  splitInstallmentsCents,
  sumCents,
  toCents,
} from './money';
import { formatDateBR, parseDateBRToISO, resolveFirstInvoiceMonth } from './date';
import {
  getAvailableBalanceBreakdown,
  getAvailableBalanceCents,
  getCardInvoiceSummary,
  getCardUsedLimitCents,
  getMonthMetrics,
  getNetWorthCents,
} from './analytics';
import { analyzeSavingsOpportunities } from './savingsEngine';
import { generateAssistantReply } from './assistantEngine';
import { createEmptyUserData } from '@/services/userFactory';
import { isPrivatePath, getModuleFromPath } from './router';

describe('Precisão decimal em centavos (money.ts)', () => {
  it('elimina erros de ponto flutuante como 0.1 + 0.2', () => {
    const total = sumCents([toCents(0.1), toCents(0.2)]);
    expect(total).toBe(30);
    expect(formatBRL(total)).toContain('0,30');
  });

  it('converte corretamente valores no formato brasileiro', () => {
    expect(parseBRLToCents('R$ 1.234,56')).toBe(123456);
    expect(parseBRLToCents('0,05')).toBe(5);
    expect(parseBRLToCents('2500')).toBe(250000);
    expect(parseBRLToCents('199.99')).toBe(19999);
  });

  it('divide parcelas de R$ 100,00 em 3x sem perder nenhum centavo (ajuste na última parcela)', () => {
    const parts = splitInstallmentsCents(10000, 3);
    expect(parts).toEqual([3333, 3333, 3334]);
    expect(sumCents(parts)).toBe(10000);
  });

  it('calcula juros compostos coerentes com aportes mensais', () => {
    const res = calculateCompoundInterest({
      initialCents: 100000,
      monthlyContributionCents: 50000,
      annualRatePercent: 12,
      months: 12,
      frequency: 'mensal',
    });
    expect(res.totalInvestedCents).toBe(700000);
    expect(res.totalInterestCents).toBeGreaterThan(0);
    expect(res.finalAmountCents).toBe(res.totalInvestedCents + res.totalInterestCents);
  });
});

describe('Datas brasileiras e fechamento de cartão (date.ts)', () => {
  it('formata e faz parse no padrão DD/MM/AAAA', () => {
    expect(formatDateBR('2026-11-29')).toBe('29/11/2026');
    expect(parseDateBRToISO('29/11/2026')).toBe('2026-11-29');
  });

  it('aloca primeira parcela conforme dia de fechamento', () => {
    expect(resolveFirstInvoiceMonth('2026-11-10', 25)).toBe('2026-11');
    expect(resolveFirstInvoiceMonth('2026-11-25', 25)).toBe('2026-12');
    expect(resolveFirstInvoiceMonth('2026-12-28', 25)).toBe('2027-01');
  });
});

describe('Novas contas zeradas e sem dados mockados', () => {
  it('inicializa conta nova com tudo estritamente zerado', () => {
    const empty = createEmptyUserData({
      ownerUserId: 'usr-1',
      name: 'Ana Paula',
      email: 'ana@exemplo.com',
    });

    expect(empty.ownerUserId).toBe('usr-1');
    expect(empty.profile.initialBalanceCents).toBe(0);
    expect(empty.profile.monthlyIncomeCents).toBe(0);
    expect(empty.transactions).toHaveLength(0);
    expect(empty.goals).toHaveLength(0);
    expect(empty.investments).toHaveLength(0);
    expect(empty.creditCards).toHaveLength(0);
    expect(Object.keys(empty.budgets)).toHaveLength(0);
    expect(getAvailableBalanceCents(empty)).toBe(0);
    expect(getNetWorthCents(empty)).toBe(0);
  });

  it('não inventa gastos nem recomendações quando a conta está vazia', () => {
    const empty = createEmptyUserData({
      ownerUserId: 'usr-2',
      name: 'Novo',
      email: 'novo@t.com',
    });
    const analysis = analyzeSavingsOpportunities(empty, '2026-11');
    expect(analysis.hasEnoughData).toBe(false);
    expect(analysis.opportunities).toHaveLength(0);
    expect(analysis.totalMonthlyPotentialCents).toBe(0);

    const reply = generateAssistantReply('Onde estou gastando mais dinheiro?', empty, '2026-11');
    expect(reply.content.toLowerCase()).toContain('ainda não há despesas');
  });

  it('gera recomendações reais e respostas contextualizadas a partir de lançamentos cadastrados', () => {
    const userData = createEmptyUserData({
      ownerUserId: 'usr-3',
      name: 'Carlos',
      email: 'carlos@t.com',
    });
    userData.transactions.push(
      {
        id: 't1',
        type: 'income',
        description: 'Salário',
        amountCents: 450000,
        category: 'Salário',
        date: '2026-11-05',
        recurrence: 'mensal',
        notes: '',
        createdAt: '2026-11-05T10:00:00Z',
      },
      {
        id: 't2',
        type: 'expense',
        description: 'Pedidos de Delivery',
        amountCents: 28000,
        category: 'Alimentação',
        date: '2026-11-12',
        recurrence: 'unica',
        paymentMethod: 'pix',
        expenseType: 'variavel',
        notes: '',
        createdAt: '2026-11-12T10:00:00Z',
      },
      {
        id: 't3',
        type: 'expense',
        description: 'Assinaturas Streaming',
        amountCents: 12000,
        category: 'Assinaturas',
        date: '2026-11-10',
        recurrence: 'mensal',
        paymentMethod: 'debito',
        expenseType: 'fixa',
        notes: '',
        createdAt: '2026-11-10T10:00:00Z',
      }
    );

    const analysis = analyzeSavingsOpportunities(userData, '2026-11');
    expect(analysis.hasEnoughData).toBe(true);
    expect(analysis.opportunities.length).toBeGreaterThan(0);
    expect(analysis.subscriptionsTotalCents).toBe(12000);

    const reply = generateAssistantReply('Como posso economizar R$ 200 por mês?', userData, '2026-11');
    expect(reply.content).toContain('200,00');
  });
});

describe('Cartões de crédito sem duplicidade de despesas', () => {
  it('distribui parcelas nas faturas corretas e evita duplicidade ao pagar fatura', () => {
    const data = createEmptyUserData({
      ownerUserId: 'usr-4',
      name: 'Teste',
      email: 't@t.com',
    });
    data.profile.initialBalanceCents = 200000;
    data.creditCards.push({
      id: 'c1',
      name: 'Cartão Teste',
      brand: 'Visa',
      color: '#2563EB',
      limitCents: 300000,
      closingDay: 20,
      dueDay: 5,
    });
    data.cardPurchases.push({
      id: 'p1',
      cardId: 'c1',
      description: 'Monitor',
      category: 'Compras pessoais',
      totalCents: 90000,
      installments: 3,
      purchaseDate: '2026-11-10',
      firstInvoiceMonth: '2026-11',
    });

    expect(getCardUsedLimitCents(data, 'c1')).toBe(90000);
    expect(getCardInvoiceSummary(data, data.creditCards[0], '2026-11').totalCents).toBe(30000);
    expect(getCardInvoiceSummary(data, data.creditCards[0], '2026-12').totalCents).toBe(30000);
    expect(getCardInvoiceSummary(data, data.creditCards[0], '2027-01').totalCents).toBe(30000);
    expect(getMonthMetrics(data, '2026-11').expenseCents).toBe(30000);

    data.paidInvoices['c1:2026-11'] = {
      key: 'c1:2026-11',
      cardId: 'c1',
      month: '2026-11',
      paidDate: '2026-11-05',
      amountCents: 30000,
    };
    data.transactions.push({
      id: 'tx-pay',
      type: 'expense',
      description: 'Pagamento Fatura',
      amountCents: 30000,
      category: 'Contas e serviços',
      date: '2026-11-05',
      recurrence: 'unica',
      paymentMethod: 'pix',
      expenseType: 'fixa',
      notes: '',
      isInvoicePayment: true,
      linkedInvoiceKey: 'c1:2026-11',
      createdAt: '2026-11-05T10:00:00Z',
    });

    expect(getMonthMetrics(data, '2026-11').expenseCents).toBe(30000);
    expect(getCardUsedLimitCents(data, 'c1')).toBe(60000);
    expect(getAvailableBalanceCents(data)).toBe(170000);
  });

  it('recalcula fechamento, vencimento e limite disponível ao editar o cartão', () => {
    const data = createEmptyUserData({
      ownerUserId: 'usr-5',
      name: 'Teste Edição',
      email: 'ed@t.com',
    });
    data.creditCards.push({
      id: 'c2',
      name: 'Nubank',
      brand: 'Mastercard',
      color: '#7C3AED',
      limitCents: 400000,
      closingDay: 25,
      dueDay: 5,
    });
    data.cardPurchases.push({
      id: 'p2',
      cardId: 'c2',
      description: 'Teclado',
      category: 'Compras pessoais',
      totalCents: 100000,
      installments: 2,
      purchaseDate: '2026-12-01',
      firstInvoiceMonth: '2026-12',
    });

    const before = getCardInvoiceSummary(data, data.creditCards[0], '2026-12', '2026-12-01');
    expect(before.closingDate).toBe('2026-12-25');
    expect(before.dueDate).toBe('2027-01-05');

    // Simula edição do cartão: troca limite, fechamento e dia de vencimento/pagamento
    data.creditCards[0] = {
      ...data.creditCards[0],
      name: 'Nubank Ultravioleta',
      limitCents: 800000,
      closingDay: 8,
      dueDay: 15,
    };

    const after = getCardInvoiceSummary(data, data.creditCards[0], '2026-12', '2026-12-01');
    expect(after.cardName).toBe('Nubank Ultravioleta');
    expect(after.closingDate).toBe('2026-12-08');
    expect(after.dueDate).toBe('2026-12-15');
    expect(after.totalCents).toBe(50000);
    expect(data.creditCards[0].limitCents - getCardUsedLimitCents(data, 'c2')).toBe(700000);
  });

  it('consolida despesas fixas diretas e parcelas no cartão em fixedExpenseCents com soma exata', () => {
    const data = createEmptyUserData({
      ownerUserId: 'usr-6',
      name: 'Teste Fixas',
      email: 'fixas@t.com',
    });
    data.transactions.push(
      {
        id: 't-fixa',
        type: 'expense',
        description: 'Internet Fibra',
        amountCents: 11990,
        category: 'Contas e serviços',
        date: '2026-12-05',
        recurrence: 'mensal',
        paymentMethod: 'pix',
        expenseType: 'fixa',
        notes: '',
        createdAt: '2026-12-05T10:00:00Z',
      },
      {
        id: 't-var',
        type: 'expense',
        description: 'Lanche',
        amountCents: 4500,
        category: 'Alimentação',
        date: '2026-12-07',
        recurrence: 'unica',
        paymentMethod: 'pix',
        expenseType: 'variavel',
        notes: '',
        createdAt: '2026-12-07T10:00:00Z',
      }
    );
    data.creditCards.push({
      id: 'c3',
      name: 'Inter',
      brand: 'Mastercard',
      color: '#EA580C',
      limitCents: 500000,
      closingDay: 25,
      dueDay: 5,
    });
    data.cardPurchases.push({
      id: 'p3',
      cardId: 'c3',
      description: 'Notebook',
      category: 'Compras pessoais',
      totalCents: 120000,
      installments: 3,
      purchaseDate: '2026-12-02',
      firstInvoiceMonth: '2026-12',
    });

    const metrics = getMonthMetrics(data, '2026-12');
    const fixedItems = metrics.expenseItems.filter((item) => item.expenseType === 'fixa');
    expect(fixedItems).toHaveLength(2);
    expect(fixedItems.some((i) => i.source === 'transaction' && i.description === 'Internet Fibra')).toBe(true);
    expect(
      fixedItems.some(
        (i) => i.source === 'card_installment' && i.cardName === 'Inter' && i.installmentLabel === '1/3'
      )
    ).toBe(true);
    expect(sumCents(fixedItems.map((i) => i.amountCents))).toBe(metrics.fixedExpenseCents);
    expect(metrics.fixedExpenseCents).toBe(51990);
    expect(metrics.expenseCents).toBe(56490);
  });

  it('projeta despesas e receitas mensais de meses anteriores para o mês atual sem duplicidade', () => {
    const data = createEmptyUserData({
      ownerUserId: 'usr-7',
      name: 'Teste Recorrência',
      email: 'rec@t.com',
    });
    data.transactions.push(
      {
        id: 't-rec-1',
        type: 'expense',
        description: 'Ser Educacional',
        amountCents: 3106,
        category: 'Faculdade e educação',
        date: '2026-11-30',
        recurrence: 'mensal',
        paymentMethod: 'pix',
        expenseType: 'variavel',
        notes: '',
        createdAt: '2026-12-01T16:50:00Z',
      },
      {
        id: 't-rec-dup',
        type: 'expense',
        description: 'Ser Educacional',
        amountCents: 3106,
        category: 'Faculdade e educação',
        date: '2026-11-30',
        recurrence: 'mensal',
        paymentMethod: 'pix',
        expenseType: 'variavel',
        notes: '',
        createdAt: '2026-12-01T16:51:00Z',
      },
      {
        id: 't-unica-nov',
        type: 'expense',
        description: 'Compra Única Novembro',
        amountCents: 10000,
        category: 'Outros',
        date: '2026-11-15',
        recurrence: 'unica',
        paymentMethod: 'pix',
        expenseType: 'variavel',
        notes: '',
        createdAt: '2026-11-15T10:00:00Z',
      },
      {
        id: 't-dez',
        type: 'expense',
        description: 'Despesa Dezembro',
        amountCents: 50000,
        category: 'Moradia',
        date: '2026-12-05',
        recurrence: 'unica',
        paymentMethod: 'pix',
        expenseType: 'fixa',
        notes: '',
        createdAt: '2026-12-05T10:00:00Z',
      }
    );

    const decMetrics = getMonthMetrics(data, '2026-12');
    // Em Dezembro, deve incluir Despesa Dezembro (500,00) + 1 única projeção de Ser Educacional (31,06),
    // ignorando a compra única de Novembro e sem duplicar a recorrência!
    expect(decMetrics.expenseCents).toBe(53106);
    expect(decMetrics.expenseItems.filter((i) => i.description === 'Ser Educacional')).toHaveLength(1);
    expect(decMetrics.expenseItems.some((i) => i.description === 'Compra Única Novembro')).toBe(false);
  });

  it('detalha com precisão exata todos os valores do Saldo Total Disponível', () => {
    const data = createEmptyUserData({
      ownerUserId: 'usr-8',
      name: 'Teste Saldo',
      email: 'saldo@t.com',
    });
    data.profile.initialBalanceCents = 100000;
    data.transactions.push(
      {
        id: 'inc-1',
        type: 'income',
        description: 'Salário',
        amountCents: 300000,
        category: 'Salário',
        date: '2026-12-01',
        recurrence: 'mensal',
        notes: '',
        createdAt: '2026-12-01T10:00:00Z',
      },
      {
        id: 'exp-pix',
        type: 'expense',
        description: 'Mercado',
        amountCents: 45050,
        category: 'Alimentação',
        date: '2026-12-02',
        recurrence: 'unica',
        paymentMethod: 'pix',
        expenseType: 'variavel',
        notes: '',
        createdAt: '2026-12-02T10:00:00Z',
      },
      {
        id: 'exp-fat',
        type: 'expense',
        description: 'Pagamento Fatura',
        amountCents: 25000,
        category: 'Contas e serviços',
        date: '2026-12-05',
        recurrence: 'unica',
        paymentMethod: 'pix',
        expenseType: 'fixa',
        notes: '',
        isInvoicePayment: true,
        linkedInvoiceKey: 'c1:2026-12',
        createdAt: '2026-12-05T10:00:00Z',
      },
      {
        id: 'exp-cc',
        type: 'expense',
        description: 'Compra no Crédito',
        amountCents: 15000,
        category: 'Compras pessoais',
        date: '2026-12-03',
        recurrence: 'unica',
        paymentMethod: 'cartao_credito',
        expenseType: 'variavel',
        notes: '',
        createdAt: '2026-12-03T10:00:00Z',
      }
    );

    const b = getAvailableBalanceBreakdown(data);
    expect(b.initialBalanceCents).toBe(100000);
    expect(b.incomesTotalCents).toBe(300000);
    expect(b.directOutflowsTotalCents).toBe(45050);
    expect(b.invoicePaymentsTotalCents).toBe(25000);
    expect(b.totalOutflowsCents).toBe(70050);
    expect(b.excludedCreditExpensesCount).toBe(1);
    expect(b.excludedCreditExpensesCents).toBe(15000);
    expect(b.availableBalanceCents).toBe(329950);
    expect(b.availableBalanceCents).toBe(getAvailableBalanceCents(data));
  });
});

describe('Proteção de rotas privadas e mapeamento (router.ts)', () => {
  it('identifica corretamente rotas privadas e públicas', () => {
    expect(isPrivatePath('/dashboard')).toBe(true);
    expect(isPrivatePath('/investimentos')).toBe(true);
    expect(isPrivatePath('/orcamentos')).toBe(true);
    expect(isPrivatePath('/')).toBe(false);
    expect(isPrivatePath('/login')).toBe(false);
    expect(isPrivatePath('/cadastro')).toBe(false);
    expect(isPrivatePath('/sobre')).toBe(false);
    expect(getModuleFromPath('/economize-mais')).toBe('savings');
  });
});
