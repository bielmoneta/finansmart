import { UserFinancialData } from '@/types/finance';

/**
 * Cria o ambiente financeiro 100% zerado para uma nova conta real.
 * Nenhum valor, movimentação, meta, orçamento, cartão ou investimento é criado automaticamente.
 */
export function createEmptyUserData(params: {
  ownerUserId: string;
  name: string;
  email: string;
  theme?: 'light' | 'dark';
}): UserFinancialData {
  return {
    version: 2,
    ownerUserId: params.ownerUserId,
    profile: {
      name: params.name,
      email: params.email,
      monthlyIncomeCents: 0,
      initialBalanceCents: 0,
      financialObjectives: [],
      currency: 'BRL',
      theme: params.theme || 'light',
      budgetAlertWarningPct: 70,
      budgetAlertCriticalPct: 90,
      notifications: {
        budgetAlerts: true,
        invoiceDueAlerts: true,
        goalReminders: true,
        savingsTips: true,
      },
      onboardingCompleted: true,
    },
    transactions: [],
    budgets: {},
    recommendationStates: {},
    goals: [],
    emergencyReserve: {
      monthlyEssentialExpensesCents: 0,
      coverageMonths: 6,
      currentReserveCents: 0,
      plannedMonthlyContributionCents: 0,
      history: [],
    },
    investments: [],
    creditCards: [],
    cardPurchases: [],
    paidInvoices: {},
    invoicePayments: [],
    invoiceSnapshots: {},
    customCategories: [],
  };
}
