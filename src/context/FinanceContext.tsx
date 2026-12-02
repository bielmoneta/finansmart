import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AuthUser,
  CardPurchase,
  CardPurchaseStatus,
  CreditCard,
  CustomCategory,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  EmergencyReserve,
  FinancialGoal,
  InvestmentAsset,
  InvestmentMovement,
  MonthlyBudget,
  NavigationModule,
  RecommendationStatus,
  Transaction,
  UserFinancialData,
  UserProfile,
} from '@/types/finance';
import {
  applyCardPurchaseCancellation,
  applyCardUpdatePreservingHistory,
  applyInvoicePayment,
  applyInvoicePaymentReversal,
  RegisterInvoicePaymentParams,
} from '@/lib/cardDomain';
import { currentMonthKey, formatMonthLabel, todayISO } from '@/lib/date';
import {
  clearCachedUserData,
  generateId,
  getActiveSession,
  getPublicTheme,
  loadUserData,
  loginUser,
  logoutUser,
  registerUser,
  savePublicTheme,
  saveUserData,
  validatePasswordPolicy,
} from '@/services/storage';
import { logSecurityEvent } from '@/lib/securityLog';
import {
  SupabaseSession,
  getValidSupabaseSession,
  isSupabaseEnabled,
  parseSupabaseHashCallback,
  saveStoredSupabaseSession,
  supabaseFetchUser,
  supabaseLoadUserData,
  supabaseSaveUserData,
  supabaseSendPasswordReset,
  supabaseSignIn,
  supabaseSignOut,
  supabaseSignUp,
  supabaseUpdatePassword,
} from '@/services/supabaseClient';
import { createEmptyUserData } from '@/services/userFactory';
import {
  MODULE_TO_PATH,
  getModuleFromPath,
  isPrivatePath,
  isPublicAuthPath,
  normalizePath,
} from '@/lib/router';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

interface FinanceContextValue {
  user: AuthUser | null;
  data: UserFinancialData | null;
  isLoading: boolean;
  theme: 'light' | 'dark';
  pathname: string;
  navigate: (to: string, options?: { replace?: boolean }) => void;
  activeModule: NavigationModule;
  setActiveModule: (module: NavigationModule) => void;
  activeMonth: string;
  setActiveMonth: (month: string) => void;
  quickTransactionOpen: boolean;
  setQuickTransactionOpen: (open: boolean) => void;
  toasts: ToastItem[];
  showToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;

  // Auth
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  register: (
    name: string,
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string; requiresEmailConfirmation?: boolean }>;
  requestPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  completePasswordReset: (newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  recoveryToken: string | null;
  logout: () => void;

  // Derived category lists
  incomeCategories: string[];
  expenseCategories: string[];

  // Mutations
  updateData: (updater: (prev: UserFinancialData) => UserFinancialData) => void;
  updateProfile: (patch: Partial<UserProfile>) => void;
  toggleTheme: () => void;

  // Transactions
  addTransaction: (tx: Omit<Transaction, 'id' | 'createdAt'>) => void;
  addTransactionsBulk: (txs: Omit<Transaction, 'id' | 'createdAt'>[]) => void;
  updateTransaction: (id: string, patch: Partial<Transaction>) => void;
  deleteTransaction: (id: string) => void;
  duplicateTransaction: (id: string) => void;

  // Budgets
  saveMonthlyBudget: (budget: MonthlyBudget) => void;
  copyPreviousMonthBudget: (targetMonth: string, sourceMonth: string) => boolean;

  // Recommendations
  setRecommendationStatus: (recId: string, status: RecommendationStatus) => void;

  // Goals
  addGoal: (goal: Omit<FinancialGoal, 'id' | 'contributions'>) => void;
  updateGoal: (id: string, patch: Partial<FinancialGoal>) => void;
  deleteGoal: (id: string) => void;
  contributeToGoal: (goalId: string, amountCents: number, date: string, note?: string) => void;

  // Emergency Reserve
  updateEmergencyReserve: (patch: Partial<EmergencyReserve>) => void;
  addEmergencyMovement: (
    type: 'aporte' | 'resgate',
    amountCents: number,
    date: string,
    note?: string
  ) => void;

  // Investments
  addInvestment: (asset: Omit<InvestmentAsset, 'id' | 'movements'>) => void;
  updateInvestment: (id: string, patch: Partial<InvestmentAsset>) => void;
  deleteInvestment: (id: string) => void;
  addInvestmentMovement: (assetId: string, movement: Omit<InvestmentMovement, 'id'>) => void;

  // Credit Cards
  addCreditCard: (card: Omit<CreditCard, 'id'>) => void;
  updateCreditCard: (id: string, patch: Partial<CreditCard>) => void;
  deleteCreditCard: (id: string) => void;
  addCardPurchase: (purchase: Omit<CardPurchase, 'id'>) => void;
  cancelCardPurchase: (
    id: string,
    status?: Extract<CardPurchaseStatus, 'cancelada' | 'estornada'>,
    reason?: string
  ) => void;
  deleteCardPurchase: (id: string) => void;
  registerInvoicePayment: (
    params: RegisterInvoicePaymentParams
  ) => { ok: true } | { ok: false; error: string };
  reverseInvoicePayment: (paymentId: string, reason?: string) => void;
  payCardInvoice: (cardId: string, month: string, amountCents: number, paidDate?: string) => void;
  unpayCardInvoice: (cardId: string, month: string) => void;

  // Custom Categories & Backup
  addCustomCategory: (cat: Omit<CustomCategory, 'id'>) => void;
  deleteCustomCategory: (id: string) => void;
  restoreBackupData: (backup: UserFinancialData) => void;
  resetAllRealData: () => void;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export const FinanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [data, setData] = useState<UserFinancialData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [publicTheme, setPublicTheme] = useState<'light' | 'dark'>(() => getPublicTheme());
  const [pathname, setPathname] = useState<string>(() => normalizePath(window.location.pathname));
  const [activeMonth, setActiveMonth] = useState<string>(currentMonthKey());
  const [quickTransactionOpen, setQuickTransactionOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [recoveryToken, setRecoveryToken] = useState<string | null>(null);
  const supabaseSessionRef = useRef<SupabaseSession | null>(null);
  const dataRef = useRef<UserFinancialData | null>(null);
  const syncInFlightRef = useRef<boolean>(false);
  const pendingSyncRef = useRef<UserFinancialData | null>(null);

  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  const showToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = generateId('toast');
    setToasts((prev) => [...prev, { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    const normalized = normalizePath(to);
    if (options?.replace) {
      window.history.replaceState({}, '', normalized);
    } else if (normalizePath(window.location.pathname) !== normalized) {
      window.history.pushState({}, '', normalized);
    }
    setPathname(normalized);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  // Sincroniza botão voltar/avançar do navegador
  useEffect(() => {
    const onPopState = () => {
      setPathname(normalizePath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Carrega sessão ativa ao abrir o aplicativo (Supabase real quando configurado, ou armazenamento local isolado)
  useEffect(() => {
    let active = true;
    const bootstrapSession = async () => {
      try {
        if (isSupabaseEnabled()) {
          // 1. Verifica callback de confirmação de e-mail ou recuperação de senha via hash da URL
          const callback = parseSupabaseHashCallback();
          if (callback) {
            window.history.replaceState({}, '', window.location.pathname);
            if (callback.type === 'recovery') {
              if (!active) return;
              setRecoveryToken(callback.accessToken);
              navigate('/recuperar-senha', { replace: true });
              setIsLoading(false);
              return;
            }
            const fetchedUser = await supabaseFetchUser(callback.accessToken);
            if (fetchedUser && active) {
              const sess: SupabaseSession = {
                access_token: callback.accessToken,
                refresh_token: callback.refreshToken,
                expires_at: Math.floor(Date.now() / 1000) + callback.expiresIn,
                user: fetchedUser,
              };
              saveStoredSupabaseSession(sess);
              supabaseSessionRef.current = sess;
              clearCachedUserData(fetchedUser.id);
              const remoteData = await supabaseLoadUserData(sess);
              if (!active) return;
              setUser(fetchedUser);
              dataRef.current = remoteData;
              setData(remoteData);
              navigate('/dashboard', { replace: true });
              setIsLoading(false);
              return;
            }
          }

          // 2. Recupera sessão ativa armazenada do Supabase
          const existing = await getValidSupabaseSession();
          if (existing && active) {
            supabaseSessionRef.current = existing;
            clearCachedUserData(existing.user.id);
            const remoteData = await supabaseLoadUserData(existing);
            if (!active) return;
            setUser(existing.user);
            dataRef.current = remoteData;
            setData(remoteData);
          }
        } else {
          const session = getActiveSession();
          if (session && active) {
            const localData = loadUserData(session);
            setUser(session);
            dataRef.current = localData;
            setData(localData);
          }
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void bootstrapSession();
    return () => {
      active = false;
    };
  }, [navigate]);

  // Guarda de rotas: bloqueia rotas privadas para visitantes e redireciona usuários autenticados
  useEffect(() => {
    if (isLoading) return;

    if (!user) {
      if (isPrivatePath(pathname)) {
        showToast({
          type: 'info',
          title: 'Acesso restrito',
          description: 'Faça login ou crie sua conta para acessar seu painel financeiro.',
        });
        navigate('/login', { replace: true });
      }
    } else {
      // Usuário autenticado acessando raiz "/" ou "/login" ou "/cadastro" vai direto ao Dashboard
      if (pathname === '/' || (isPublicAuthPath(pathname) && !recoveryToken)) {
        navigate('/dashboard', { replace: true });
      }
    }
  }, [isLoading, user, pathname, recoveryToken, navigate, showToast]);

  const theme: 'light' | 'dark' = data?.profile.theme || publicTheme;

  // Sincroniza tema claro/escuro na raiz HTML
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const activeModule: NavigationModule = useMemo(() => {
    return getModuleFromPath(pathname) || 'dashboard';
  }, [pathname]);

  const setActiveModule = useCallback(
    (module: NavigationModule) => {
      navigate(MODULE_TO_PATH[module]);
    },
    [navigate]
  );

  const flushSupabaseSync = useCallback(async () => {
    if (syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    try {
      while (pendingSyncRef.current) {
        const snapshot = pendingSyncRef.current;
        pendingSyncRef.current = null;
        const valid = await getValidSupabaseSession();
        if (!valid) {
          showToast({
            type: 'error',
            title: 'Sessão expirada',
            description: 'Faça login novamente para sincronizar suas alterações.',
          });
          break;
        }
        supabaseSessionRef.current = valid;
        const ok = await supabaseSaveUserData(valid, snapshot);
        if (!ok) {
          showToast({
            type: 'error',
            title: 'Falha ao sincronizar na nuvem',
            description: 'Verifique sua conexão e tente novamente.',
          });
        }
      }
    } finally {
      syncInFlightRef.current = false;
    }
  }, [showToast]);

  const persistUserSnapshot = useCallback(
    (userId: string, next: UserFinancialData) => {
      if (isSupabaseEnabled()) {
        // Em modo Supabase, dados financeiros permanecem apenas em memória e PostgreSQL (RLS),
        // sem espelhamento em texto plano no localStorage. Sincronização imediata e sequencial
        // elimina cancelamentos duplicados e perda ao recarregar a página.
        if (!supabaseSessionRef.current) return;
        pendingSyncRef.current = next;
        void flushSupabaseSync();
        return;
      }

      saveUserData(userId, next);
    },
    [flushSupabaseSync]
  );

  // Garante envio imediato de qualquer pendência caso o usuário recarregue/feche a aba
  useEffect(() => {
    const handlePageHide = () => {
      if (isSupabaseEnabled() && pendingSyncRef.current && supabaseSessionRef.current) {
        const snapshot = pendingSyncRef.current;
        pendingSyncRef.current = null;
        void supabaseSaveUserData(supabaseSessionRef.current, snapshot);
      }
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => window.removeEventListener('pagehide', handlePageHide);
  }, []);

  const updateData = useCallback(
    (updater: (prev: UserFinancialData) => UserFinancialData) => {
      if (!user || !dataRef.current) return;
      const next = updater(dataRef.current);
      dataRef.current = next;
      setData(next);
      persistUserSnapshot(user.id, next);
    },
    [user, persistUserSnapshot]
  );

  const login = useCallback(
    async (email: string, password: string) => {
      if (isSupabaseEnabled()) {
        const res = await supabaseSignIn({ email, password });
        if (!res.ok) return { ok: false, error: res.error };
        supabaseSessionRef.current = res.session;
        const loaded = await supabaseLoadUserData(res.session);
        setUser(res.session.user);
        dataRef.current = loaded;
        setData(loaded);
        navigate('/dashboard', { replace: true });
        showToast({ type: 'success', title: `Bem-vindo(a) de volta, ${res.session.user.name}!` });
        return { ok: true };
      }

      const res = await loginUser({ email, password });
      if (!res.ok) return { ok: false, error: res.error };
      const loaded = loadUserData(res.user);
      setUser(res.user);
      dataRef.current = loaded;
      setData(loaded);
      navigate('/dashboard', { replace: true });
      showToast({ type: 'success', title: `Bem-vindo(a) de volta, ${res.user.name}!` });
      return { ok: true };
    },
    [navigate, showToast]
  );

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      if (isSupabaseEnabled()) {
        const cleanName = name.trim();
        if (cleanName.length < 2 || cleanName.length > 100) {
          return { ok: false, error: 'Informe seu nome completo (entre 2 e 100 caracteres).' };
        }
        const pwCheck = validatePasswordPolicy(password);
        if (!pwCheck.ok) {
          return { ok: false, error: pwCheck.error };
        }
        const res = await supabaseSignUp({ name: cleanName, email, password });
        if (!res.ok) return { ok: false, error: res.error };
        if (res.requiresEmailConfirmation || !res.session) {
          showToast({
            type: 'info',
            title: 'Confirme seu e-mail para continuar',
            description: 'Enviamos um link de confirmação para o e-mail informado.',
          });
          return { ok: true, requiresEmailConfirmation: true };
        }
        supabaseSessionRef.current = res.session;
        clearCachedUserData(res.session.user.id);
        const loaded = await supabaseLoadUserData(res.session);
        setUser(res.session.user);
        dataRef.current = loaded;
        setData(loaded);
        navigate('/dashboard', { replace: true });
        showToast({
          type: 'success',
          title: 'Conta criada com sucesso!',
          description: 'Seu painel financeiro começa zerado e pronto para seus dados reais.',
        });
        return { ok: true };
      }

      const res = await registerUser({ name, email, password });
      if (!res.ok) return { ok: false, error: res.error };
      const loaded = loadUserData(res.user);
      setUser(res.user);
      dataRef.current = loaded;
      setData(loaded);
      navigate('/dashboard', { replace: true });
      showToast({
        type: 'success',
        title: 'Conta criada com sucesso!',
        description: 'Seu painel financeiro começa zerado e pronto para seus dados reais.',
      });
      return { ok: true };
    },
    [navigate, showToast]
  );

  const requestPasswordReset = useCallback(
    async (email: string) => {
      const res = await supabaseSendPasswordReset(email);
      if (res.ok) {
        showToast({
          type: 'success',
          title: 'E-mail de recuperação enviado!',
          description: 'Verifique sua caixa de entrada e siga o link seguro para redefinir a senha.',
        });
      }
      return res;
    },
    [showToast]
  );

  const completePasswordReset = useCallback(
    async (newPassword: string) => {
      if (!recoveryToken) {
        return { ok: false, error: 'Link de recuperação ausente ou expirado. Solicite um novo.' };
      }
      const pwCheck = validatePasswordPolicy(newPassword);
      if (!pwCheck.ok) {
        return { ok: false, error: pwCheck.error };
      }
      const res = await supabaseUpdatePassword(recoveryToken, newPassword);
      if (res.ok) {
        setRecoveryToken(null);
        showToast({
          type: 'success',
          title: 'Senha atualizada com sucesso!',
          description: 'Agora você pode entrar com a sua nova senha.',
        });
        navigate('/login', { replace: true });
      }
      return res;
    },
    [recoveryToken, navigate, showToast]
  );

  const logout = useCallback(() => {
    pendingSyncRef.current = null;
    if (isSupabaseEnabled()) {
      clearCachedUserData(user?.id);
      void supabaseSignOut();
      supabaseSessionRef.current = null;
    }
    logSecurityEvent('auth_logout', { mode: isSupabaseEnabled() ? 'supabase' : 'local' });
    logoutUser();
    dataRef.current = null;
    setUser(null);
    setData(null);
    navigate('/', { replace: true });
    showToast({ type: 'info', title: 'Sessão encerrada com segurança.' });
  }, [user?.id, navigate, showToast]);

  const updateProfile = useCallback(
    (patch: Partial<UserProfile>) => {
      updateData((prev) => ({
        ...prev,
        profile: { ...prev.profile, ...patch },
      }));
    },
    [updateData]
  );

  const toggleTheme = useCallback(() => {
    const next: 'light' | 'dark' = theme === 'dark' ? 'light' : 'dark';
    setPublicTheme(next);
    savePublicTheme(next);
    if (user) {
      updateData((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          theme: next,
        },
      }));
    }
  }, [theme, user, updateData]);

  // Transactions
  const addTransaction = useCallback(
    (tx: Omit<Transaction, 'id' | 'createdAt'>) => {
      const entry: Transaction = {
        ...tx,
        id: generateId('tx'),
        createdAt: new Date().toISOString(),
      };
      updateData((prev) => ({
        ...prev,
        transactions: [entry, ...prev.transactions],
      }));
      const txMonth = tx.date?.slice(0, 7);
      const isDifferentMonth = Boolean(txMonth && /^\d{4}-\d{2}$/.test(txMonth) && txMonth !== activeMonth);
      const projectsIntoActiveMonth = Boolean(
        isDifferentMonth &&
          txMonth &&
          txMonth < activeMonth &&
          (tx.recurrence === 'mensal' ||
            (tx.recurrence === 'anual' && txMonth.slice(5, 7) === activeMonth.slice(5, 7)))
      );

      showToast({
        type: 'success',
        title: tx.type === 'income' ? 'Receita registrada!' : 'Despesa registrada!',
        description: projectsIntoActiveMonth
          ? `${tx.description} • recorrente ativa também em ${formatMonthLabel(activeMonth, true)}`
          : isDifferentMonth && txMonth
          ? `${tx.description} • salva em ${formatMonthLabel(txMonth, true)} (altere o mês no topo para filtrar)`
          : tx.description,
      });
    },
    [activeMonth, updateData, showToast]
  );

  const addTransactionsBulk = useCallback(
    (txs: Omit<Transaction, 'id' | 'createdAt'>[]) => {
      const now = new Date().toISOString();
      const entries: Transaction[] = txs.map((tx) => ({
        ...tx,
        id: generateId('tx'),
        createdAt: now,
      }));
      updateData((prev) => ({
        ...prev,
        transactions: [...entries, ...prev.transactions],
      }));
      showToast({
        type: 'success',
        title: `${entries.length} movimentações importadas!`,
      });
    },
    [updateData, showToast]
  );

  const updateTransaction = useCallback(
    (id: string, patch: Partial<Transaction>) => {
      updateData((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      }));
      showToast({ type: 'success', title: 'Movimentação atualizada!' });
    },
    [updateData, showToast]
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      updateData((prev) => ({
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== id),
      }));
      showToast({ type: 'info', title: 'Movimentação excluída.' });
    },
    [updateData, showToast]
  );

  const duplicateTransaction = useCallback(
    (id: string) => {
      updateData((prev) => {
        const target = prev.transactions.find((t) => t.id === id);
        if (!target) return prev;
        const copy: Transaction = {
          ...target,
          id: generateId('tx'),
          description: `${target.description} (Cópia)`,
          createdAt: new Date().toISOString(),
        };
        return {
          ...prev,
          transactions: [copy, ...prev.transactions],
        };
      });
      showToast({ type: 'success', title: 'Lançamento duplicado!' });
    },
    [updateData, showToast]
  );

  // Budgets
  const saveMonthlyBudget = useCallback(
    (budget: MonthlyBudget) => {
      updateData((prev) => ({
        ...prev,
        budgets: {
          ...prev.budgets,
          [budget.month]: budget,
        },
      }));
      showToast({ type: 'success', title: 'Orçamento mensal salvo!' });
    },
    [updateData, showToast]
  );

  const copyPreviousMonthBudget = useCallback(
    (targetMonth: string, sourceMonth: string): boolean => {
      if (!data?.budgets[sourceMonth]) {
        showToast({
          type: 'error',
          title: 'Nenhum orçamento encontrado no mês anterior.',
        });
        return false;
      }
      const source = data.budgets[sourceMonth];
      updateData((prev) => ({
        ...prev,
        budgets: {
          ...prev.budgets,
          [targetMonth]: {
            month: targetMonth,
            overallLimitCents: source.overallLimitCents,
            categoryLimits: { ...source.categoryLimits },
          },
        },
      }));
      showToast({ type: 'success', title: 'Planejamento copiado do mês anterior!' });
      return true;
    },
    [data?.budgets, updateData, showToast]
  );

  // Recommendations
  const setRecommendationStatus = useCallback(
    (recId: string, status: RecommendationStatus) => {
      updateData((prev) => ({
        ...prev,
        recommendationStates: {
          ...prev.recommendationStates,
          [recId]: { status, updatedAt: todayISO() },
        },
      }));
      showToast({ type: 'success', title: 'Status da recomendação atualizado.' });
    },
    [updateData, showToast]
  );

  // Goals
  const addGoal = useCallback(
    (goal: Omit<FinancialGoal, 'id' | 'contributions'>) => {
      const entry: FinancialGoal = {
        ...goal,
        id: generateId('goal'),
        contributions:
          goal.currentCents > 0
            ? [
                {
                  id: generateId('gc'),
                  date: goal.startDate || todayISO(),
                  amountCents: goal.currentCents,
                  note: 'Valor inicial acumulado',
                },
              ]
            : [],
      };
      updateData((prev) => ({ ...prev, goals: [...prev.goals, entry] }));
      showToast({ type: 'success', title: 'Meta financeira criada!' });
    },
    [updateData, showToast]
  );

  const updateGoal = useCallback(
    (id: string, patch: Partial<FinancialGoal>) => {
      updateData((prev) => ({
        ...prev,
        goals: prev.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)),
      }));
      showToast({ type: 'success', title: 'Meta atualizada!' });
    },
    [updateData, showToast]
  );

  const deleteGoal = useCallback(
    (id: string) => {
      updateData((prev) => ({
        ...prev,
        goals: prev.goals.filter((g) => g.id !== id),
      }));
      showToast({ type: 'info', title: 'Meta removida.' });
    },
    [updateData, showToast]
  );

  const contributeToGoal = useCallback(
    (goalId: string, amountCents: number, date: string, note?: string) => {
      updateData((prev) => ({
        ...prev,
        goals: prev.goals.map((g) => {
          if (g.id !== goalId) return g;
          return {
            ...g,
            currentCents: Math.max(0, g.currentCents + amountCents),
            contributions: [
              { id: generateId('gc'), date, amountCents, note },
              ...g.contributions,
            ],
          };
        }),
      }));
      showToast({ type: 'success', title: 'Aporte registrado na meta!' });
    },
    [updateData, showToast]
  );

  // Emergency Reserve
  const updateEmergencyReserve = useCallback(
    (patch: Partial<EmergencyReserve>) => {
      updateData((prev) => ({
        ...prev,
        emergencyReserve: { ...prev.emergencyReserve, ...patch },
      }));
    },
    [updateData]
  );

  const addEmergencyMovement = useCallback(
    (type: 'aporte' | 'resgate', amountCents: number, date: string, note?: string) => {
      updateData((prev) => {
        const delta = type === 'aporte' ? amountCents : -amountCents;
        const nextCurrent = Math.max(0, prev.emergencyReserve.currentReserveCents + delta);
        return {
          ...prev,
          emergencyReserve: {
            ...prev.emergencyReserve,
            currentReserveCents: nextCurrent,
            history: [
              { id: generateId('er'), date, type, amountCents, note },
              ...prev.emergencyReserve.history,
            ],
          },
        };
      });
      showToast({
        type: 'success',
        title: type === 'aporte' ? 'Aporte adicionado à reserva!' : 'Resgate registrado na reserva.',
      });
    },
    [updateData, showToast]
  );

  // Investments
  const addInvestment = useCallback(
    (asset: Omit<InvestmentAsset, 'id' | 'movements'>) => {
      const entry: InvestmentAsset = {
        ...asset,
        id: generateId('inv'),
        movements: [
          {
            id: generateId('im'),
            type: 'aporte',
            date: asset.applicationDate,
            quantity: asset.quantity,
            unitPriceCents: asset.averagePriceCents,
            amountCents: asset.investedCents,
            note: 'Aplicação inicial',
          },
        ],
      };
      updateData((prev) => ({ ...prev, investments: [...prev.investments, entry] }));
      showToast({ type: 'success', title: 'Investimento cadastrado!' });
    },
    [updateData, showToast]
  );

  const updateInvestment = useCallback(
    (id: string, patch: Partial<InvestmentAsset>) => {
      updateData((prev) => ({
        ...prev,
        investments: prev.investments.map((i) => (i.id === id ? { ...i, ...patch } : i)),
      }));
      showToast({ type: 'success', title: 'Ativo atualizado!' });
    },
    [updateData, showToast]
  );

  const deleteInvestment = useCallback(
    (id: string) => {
      updateData((prev) => ({
        ...prev,
        investments: prev.investments.filter((i) => i.id !== id),
      }));
      showToast({ type: 'info', title: 'Ativo removido da carteira.' });
    },
    [updateData, showToast]
  );

  const addInvestmentMovement = useCallback(
    (assetId: string, movement: Omit<InvestmentMovement, 'id'>) => {
      updateData((prev) => ({
        ...prev,
        investments: prev.investments.map((asset) => {
          if (asset.id !== assetId) return asset;
          const newMov: InvestmentMovement = { ...movement, id: generateId('im') };
          let nextQty = asset.quantity;
          let nextInvested = asset.investedCents;
          let nextCurrent = asset.currentValueCents;
          let nextAvgPrice = asset.averagePriceCents;

          if (movement.type === 'aporte') {
            nextInvested = asset.investedCents + movement.amountCents;
            nextCurrent = asset.currentValueCents + movement.amountCents;
            if (movement.quantity && movement.quantity > 0) {
              nextQty = Number((asset.quantity + movement.quantity).toFixed(6));
              nextAvgPrice = nextQty > 0 ? Math.round(nextInvested / nextQty) : nextInvested;
            }
          } else if (movement.type === 'retirada') {
            nextCurrent = Math.max(0, asset.currentValueCents - movement.amountCents);
            if (movement.quantity && movement.quantity > 0 && asset.quantity > 0) {
              const ratio = Math.min(1, movement.quantity / asset.quantity);
              nextQty = Math.max(0, Number((asset.quantity - movement.quantity).toFixed(6)));
              nextInvested = Math.max(0, Math.round(asset.investedCents * (1 - ratio)));
            } else {
              nextInvested = Math.max(0, asset.investedCents - movement.amountCents);
            }
          }

          return {
            ...asset,
            quantity: nextQty,
            investedCents: nextInvested,
            currentValueCents: nextCurrent,
            averagePriceCents: nextAvgPrice,
            lastManualUpdate: todayISO(),
            movements: [newMov, ...asset.movements],
          };
        }),
      }));
      showToast({
        type: 'success',
        title:
          movement.type === 'aporte'
            ? 'Aporte registrado!'
            : movement.type === 'retirada'
            ? 'Retirada registrada!'
            : 'Rendimento/dividendo registrado!',
      });
    },
    [updateData, showToast]
  );

  // Credit Cards
  const addCreditCard = useCallback(
    (card: Omit<CreditCard, 'id'>) => {
      updateData((prev) => ({
        ...prev,
        creditCards: [...prev.creditCards, { ...card, id: generateId('card') }],
      }));
      showToast({ type: 'success', title: 'Cartão cadastrado!' });
    },
    [updateData, showToast]
  );

  const updateCreditCard = useCallback(
    (id: string, patch: Partial<CreditCard>) => {
      updateData((prev) => applyCardUpdatePreservingHistory(prev, id, patch));
      showToast({
        type: 'success',
        title: 'Cartão atualizado!',
        description: 'Faturas fechadas e históricas foram preservadas.',
      });
    },
    [updateData, showToast]
  );

  const deleteCreditCard = useCallback(
    (id: string) => {
      updateData((prev) => ({
        ...prev,
        creditCards: prev.creditCards.filter((c) => c.id !== id),
        cardPurchases: prev.cardPurchases.filter((p) => p.cardId !== id),
      }));
      showToast({ type: 'info', title: 'Cartão e compras vinculadas removidos.' });
    },
    [updateData, showToast]
  );

  const addCardPurchase = useCallback(
    (purchase: Omit<CardPurchase, 'id'>) => {
      updateData((prev) => ({
        ...prev,
        cardPurchases: [
          { ...purchase, status: purchase.status || 'ativa', id: generateId('cp') },
          ...prev.cardPurchases,
        ],
      }));
      showToast({
        type: 'success',
        title: 'Compra lançada no cartão!',
        description:
          purchase.installments > 1
            ? `Parcelada em ${purchase.installments}x distribuídas nas faturas correspondentes.`
            : 'Alocada na fatura correspondente ao ciclo de fechamento.',
      });
    },
    [updateData, showToast]
  );

  const cancelCardPurchase = useCallback(
    (
      id: string,
      status: Extract<CardPurchaseStatus, 'cancelada' | 'estornada'> = 'estornada',
      reason?: string
    ) => {
      updateData((prev) => applyCardPurchaseCancellation(prev, id, status, reason));
      showToast({
        type: 'info',
        title: status === 'estornada' ? 'Compra estornada!' : 'Compra cancelada!',
        description: 'O histórico foi preservado e o limite do cartão foi atualizado.',
      });
    },
    [updateData, showToast]
  );

  const deleteCardPurchase = useCallback(
    (id: string) => {
      cancelCardPurchase(id, 'estornada', 'Estorno registrado pelo usuário');
    },
    [cancelCardPurchase]
  );

  const registerInvoicePayment = useCallback(
    (params: RegisterInvoicePaymentParams): { ok: true } | { ok: false; error: string } => {
      if (!user || !dataRef.current) {
        return { ok: false, error: 'Sessão não carregada.' };
      }
      const res = applyInvoicePayment(dataRef.current, params, generateId);
      if (!res.ok) {
        showToast({ type: 'error', title: 'Pagamento não registrado', description: res.error });
        return { ok: false, error: res.error };
      }
      dataRef.current = res.data;
      setData(res.data);
      persistUserSnapshot(user.id, res.data);
      showToast({
        type: 'success',
        title:
          res.remainingCents === 0 ? 'Fatura quitada integralmente!' : 'Pagamento parcial registrado!',
        description:
          res.remainingCents === 0
            ? 'Limite liberado e saldo em conta atualizado sem duplicar despesas.'
            : 'Saldo da fatura e limite disponível atualizados sem duplicar despesas.',
      });
      return { ok: true };
    },
    [user, persistUserSnapshot, showToast]
  );

  const reverseInvoicePayment = useCallback(
    (paymentId: string, reason?: string) => {
      updateData((prev) => applyInvoicePaymentReversal(prev, paymentId, reason));
      showToast({
        type: 'info',
        title: 'Pagamento de fatura estornado.',
        description: 'O registro foi preservado no histórico e o saldo/limite foram recalculados.',
      });
    },
    [updateData, showToast]
  );

  const payCardInvoice = useCallback(
    (cardId: string, month: string, amountCents: number, paidDate = todayISO()) => {
      registerInvoicePayment({
        cardId,
        referenceMonth: month,
        amountCents,
        paidDate,
      });
    },
    [registerInvoicePayment]
  );

  const unpayCardInvoice = useCallback(
    (cardId: string, month: string) => {
      const key = `${cardId}:${month}`;
      updateData((prev) => {
        const activeIds = (prev.invoicePayments || [])
          .filter((p) => p.invoiceKey === key && !p.reversedAt)
          .map((p) => p.id);
        let next = prev;
        if (activeIds.length > 0) {
          for (const pid of activeIds) {
            next = applyInvoicePaymentReversal(next, pid, 'Estorno de fatura');
          }
          return next;
        }
        return applyInvoicePaymentReversal(next, `legacy-pay-${key}`, 'Estorno de fatura');
      });
      showToast({ type: 'info', title: 'Pagamento de fatura estornado.' });
    },
    [updateData, showToast]
  );

  // Custom Categories & Backup
  const addCustomCategory = useCallback(
    (cat: Omit<CustomCategory, 'id'>) => {
      updateData((prev) => ({
        ...prev,
        customCategories: [...prev.customCategories, { ...cat, id: generateId('cat') }],
      }));
      showToast({ type: 'success', title: `Categoria "${cat.name}" adicionada!` });
    },
    [updateData, showToast]
  );

  const deleteCustomCategory = useCallback(
    (id: string) => {
      updateData((prev) => ({
        ...prev,
        customCategories: prev.customCategories.filter((c) => c.id !== id),
      }));
      showToast({ type: 'info', title: 'Categoria personalizada removida.' });
    },
    [updateData, showToast]
  );

  const restoreBackupData = useCallback(
    (backup: UserFinancialData) => {
      if (!user) return;
      const merged: UserFinancialData = {
        ...backup,
        ownerUserId: user.id,
        profile: {
          ...backup.profile,
          email: user.email,
        },
      };
      dataRef.current = merged;
      setData(merged);
      persistUserSnapshot(user.id, merged);
      showToast({ type: 'success', title: 'Backup restaurado com sucesso!' });
    },
    [user, persistUserSnapshot, showToast]
  );

  const resetAllRealData = useCallback(() => {
    if (!user) return;
    const clean = createEmptyUserData({
      ownerUserId: user.id,
      name: user.name,
      email: user.email,
      theme: data?.profile.theme || 'light',
    });
    dataRef.current = clean;
    setData(clean);
    persistUserSnapshot(user.id, clean);
    showToast({ type: 'info', title: 'Todos os dados da conta foram zerados.' });
  }, [user, data?.profile.theme, persistUserSnapshot, showToast]);

  const incomeCategories = useMemo(() => {
    const custom = (data?.customCategories || [])
      .filter((c) => c.type === 'income')
      .map((c) => c.name);
    return Array.from(new Set([...DEFAULT_INCOME_CATEGORIES, ...custom]));
  }, [data?.customCategories]);

  const expenseCategories = useMemo(() => {
    const custom = (data?.customCategories || [])
      .filter((c) => c.type === 'expense')
      .map((c) => c.name);
    return Array.from(new Set([...DEFAULT_EXPENSE_CATEGORIES, ...custom]));
  }, [data?.customCategories]);

  const value: FinanceContextValue = {
    user,
    data,
    isLoading,
    theme,
    pathname,
    navigate,
    activeModule,
    setActiveModule,
    activeMonth,
    setActiveMonth,
    quickTransactionOpen,
    setQuickTransactionOpen,
    toasts,
    showToast,
    dismissToast,
    login,
    register,
    requestPasswordReset,
    completePasswordReset,
    recoveryToken,
    logout,
    incomeCategories,
    expenseCategories,
    updateData,
    updateProfile,
    toggleTheme,
    addTransaction,
    addTransactionsBulk,
    updateTransaction,
    deleteTransaction,
    duplicateTransaction,
    saveMonthlyBudget,
    copyPreviousMonthBudget,
    setRecommendationStatus,
    addGoal,
    updateGoal,
    deleteGoal,
    contributeToGoal,
    updateEmergencyReserve,
    addEmergencyMovement,
    addInvestment,
    updateInvestment,
    deleteInvestment,
    addInvestmentMovement,
    addCreditCard,
    updateCreditCard,
    deleteCreditCard,
    addCardPurchase,
    cancelCardPurchase,
    deleteCardPurchase,
    registerInvoicePayment,
    reverseInvoicePayment,
    payCardInvoice,
    unpayCardInvoice,
    addCustomCategory,
    deleteCustomCategory,
    restoreBackupData,
    resetAllRealData,
  };

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
};

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance deve ser usado dentro de FinanceProvider');
  return ctx;
}
