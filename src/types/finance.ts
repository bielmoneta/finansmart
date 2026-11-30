export type TransactionType = 'income' | 'expense';

export type RecurrenceType = 'unica' | 'semanal' | 'mensal' | 'anual';

export type PaymentMethod =
  | 'pix'
  | 'debito'
  | 'dinheiro'
  | 'boleto'
  | 'transferencia'
  | 'cartao_credito';

export type ExpenseKind = 'fixa' | 'variavel';

export interface Transaction {
  id: string;
  type: TransactionType;
  description: string;
  amountCents: number;
  category: string;
  date: string; // YYYY-MM-DD
  recurrence: RecurrenceType;
  notes: string;
  paymentMethod?: PaymentMethod;
  expenseType?: ExpenseKind;
  isInvoicePayment?: boolean;
  linkedInvoiceKey?: string; // `${cardId}:${YYYY-MM}`
  createdAt: string;
}

export interface MonthlyBudget {
  month: string; // YYYY-MM
  overallLimitCents: number;
  categoryLimits: Record<string, number>; // category -> cents
}

export type RecommendationStatus =
  | 'pendente'
  | 'em_andamento'
  | 'concluida'
  | 'nao_aplicavel';

export interface RecommendationState {
  status: RecommendationStatus;
  updatedAt: string;
}

export type GoalPriority = 'alta' | 'media' | 'baixa';

export interface GoalContribution {
  id: string;
  date: string; // YYYY-MM-DD
  amountCents: number;
  note?: string;
}

export interface FinancialGoal {
  id: string;
  name: string;
  description: string;
  targetCents: number;
  currentCents: number;
  startDate: string; // YYYY-MM-DD
  deadlineDate: string; // YYYY-MM-DD
  priority: GoalPriority;
  category: string;
  contributions: GoalContribution[];
}

export interface EmergencyReserveMovement {
  id: string;
  date: string; // YYYY-MM-DD
  type: 'aporte' | 'resgate';
  amountCents: number;
  note?: string;
}

export interface EmergencyReserve {
  monthlyEssentialExpensesCents: number;
  coverageMonths: 3 | 6 | 9 | 12;
  currentReserveCents: number;
  plannedMonthlyContributionCents: number;
  history: EmergencyReserveMovement[];
}

export type AssetClass =
  | 'renda_fixa'
  | 'acoes'
  | 'fiis'
  | 'etfs'
  | 'tesouro_direto'
  | 'criptomoedas'
  | 'outros';

export interface InvestmentMovement {
  id: string;
  type: 'aporte' | 'retirada' | 'dividendo';
  date: string; // YYYY-MM-DD
  quantity?: number;
  unitPriceCents?: number;
  amountCents: number;
  note?: string;
}

export interface InvestmentAsset {
  id: string;
  name: string;
  assetClass: AssetClass;
  quantity: number;
  averagePriceCents: number;
  investedCents: number;
  currentValueCents: number;
  lastManualUpdate: string; // YYYY-MM-DD
  applicationDate: string; // YYYY-MM-DD
  notes?: string;
  movements: InvestmentMovement[];
}

export interface CreditCard {
  id: string;
  name: string;
  brand: string;
  color: string;
  limitCents: number;
  closingDay: number;
  dueDay: number;
}

export interface CardPurchase {
  id: string;
  cardId: string;
  description: string;
  category: string;
  totalCents: number;
  installments: number;
  purchaseDate: string; // YYYY-MM-DD
  firstInvoiceMonth: string; // YYYY-MM
  notes?: string;
}

export interface PaidInvoice {
  key: string; // `${cardId}:${YYYY-MM}`
  cardId: string;
  month: string; // YYYY-MM
  paidDate: string; // YYYY-MM-DD
  amountCents: number;
}

export interface CustomCategory {
  id: string;
  name: string;
  type: TransactionType;
  color: string;
}

export interface NotificationPrefs {
  budgetAlerts: boolean;
  invoiceDueAlerts: boolean;
  goalReminders: boolean;
  savingsTips: boolean;
}

export interface UserProfile {
  name: string;
  email: string;
  monthlyIncomeCents: number;
  initialBalanceCents: number;
  financialObjectives: string[];
  currency: 'BRL';
  theme: 'light' | 'dark';
  budgetAlertWarningPct: number;
  budgetAlertCriticalPct: number;
  notifications: NotificationPrefs;
  onboardingCompleted: boolean;
}

export interface UserFinancialData {
  version: number;
  ownerUserId?: string;
  profile: UserProfile;
  transactions: Transaction[];
  budgets: Record<string, MonthlyBudget>; // keyed by YYYY-MM
  recommendationStates: Record<string, RecommendationState>;
  goals: FinancialGoal[];
  emergencyReserve: EmergencyReserve;
  investments: InvestmentAsset[];
  creditCards: CreditCard[];
  cardPurchases: CardPurchase[];
  paidInvoices: Record<string, PaidInvoice>;
  customCategories: CustomCategory[];
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

export type NavigationModule =
  | 'dashboard'
  | 'transactions'
  | 'budgets'
  | 'savings'
  | 'goals'
  | 'emergency'
  | 'investments'
  | 'cards'
  | 'simulators'
  | 'calendar'
  | 'reports'
  | 'assistant'
  | 'settings';

export const DEFAULT_INCOME_CATEGORIES = [
  'Salário',
  'Bolsa ou estágio',
  'Renda extra',
  'Freelances',
  'Rendimentos de investimentos',
  'Outras fontes de renda',
] as const;

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Alimentação',
  'Transporte',
  'Moradia',
  'Faculdade e educação',
  'Saúde',
  'Lazer',
  'Assinaturas',
  'Compras pessoais',
  'Contas e serviços',
  'Outros gastos',
] as const;

export const ESSENTIAL_EXPENSE_CATEGORIES = [
  'Alimentação',
  'Transporte',
  'Moradia',
  'Faculdade e educação',
  'Saúde',
  'Contas e serviços',
];

export const CATEGORY_COLORS: Record<string, string> = {
  'Salário': '#10B981',
  'Bolsa ou estágio': '#06B6D4',
  'Renda extra': '#3B82F6',
  'Freelances': '#8B5CF6',
  'Rendimentos de investimentos': '#14B8A6',
  'Outras fontes de renda': '#64748B',
  'Alimentação': '#F97316',
  'Transporte': '#3B82F6',
  'Moradia': '#6366F1',
  'Faculdade e educação': '#8B5CF6',
  'Saúde': '#EC4899',
  'Lazer': '#F59E0B',
  'Assinaturas': '#06B6D4',
  'Compras pessoais': '#EF4444',
  'Contas e serviços': '#14B8A6',
  'Outros gastos': '#64748B',
};

export const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  renda_fixa: 'Renda Fixa',
  acoes: 'Ações',
  fiis: 'Fundos Imobiliários (FIIs)',
  etfs: 'ETFs',
  tesouro_direto: 'Tesouro Direto',
  criptomoedas: 'Criptomoedas',
  outros: 'Outros Investimentos',
};

export const ASSET_CLASS_COLORS: Record<AssetClass, string> = {
  renda_fixa: '#10B981',
  tesouro_direto: '#0EA5E9',
  acoes: '#6366F1',
  fiis: '#F59E0B',
  etfs: '#8B5CF6',
  criptomoedas: '#EC4899',
  outros: '#64748B',
};

export const RISKY_ASSET_CLASSES: AssetClass[] = ['acoes', 'fiis', 'etfs', 'criptomoedas'];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  pix: 'PIX',
  debito: 'Cartão de Débito',
  dinheiro: 'Dinheiro',
  boleto: 'Boleto',
  transferencia: 'Transferência',
  cartao_credito: 'Cartão de Crédito',
};

export const RECURRENCE_LABELS: Record<RecurrenceType, string> = {
  unica: 'Única',
  semanal: 'Semanal',
  mensal: 'Mensal',
  anual: 'Anual',
};
