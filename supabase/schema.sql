-- ============================================================================
-- FinanSmart — Schema PostgreSQL + Row Level Security (Supabase Ready)
-- Todos os valores financeiros utilizam BIGINT (centavos inteiros) para precisão
-- decimal exata. Novas contas iniciam 100% zeradas e isoladas via auth.uid().
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Perfis de Usuários
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  monthly_income_cents BIGINT NOT NULL DEFAULT 0,
  initial_balance_cents BIGINT NOT NULL DEFAULT 0,
  financial_objectives TEXT[] NOT NULL DEFAULT '{}',
  currency TEXT NOT NULL DEFAULT 'BRL',
  theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
  budget_alert_warning_pct INTEGER NOT NULL DEFAULT 70,
  budget_alert_critical_pct INTEGER NOT NULL DEFAULT 90,
  notifications JSONB NOT NULL DEFAULT '{"budgetAlerts":true,"invoiceDueAlerts":true,"goalReminders":true,"savingsTips":true}'::jsonb,
  onboarding_completed BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Categorias Personalizadas
CREATE TABLE IF NOT EXISTS public.custom_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  color TEXT NOT NULL DEFAULT '#3B82F6',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Movimentações Financeiras (Receitas e Despesas)
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  description TEXT NOT NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents >= 0),
  category TEXT NOT NULL,
  date DATE NOT NULL,
  recurrence TEXT NOT NULL DEFAULT 'unica' CHECK (recurrence IN ('unica', 'semanal', 'mensal', 'anual')),
  payment_method TEXT CHECK (payment_method IN ('pix', 'debito', 'dinheiro', 'boleto', 'transferencia', 'cartao_credito')),
  expense_type TEXT CHECK (expense_type IN ('fixa', 'variavel')),
  notes TEXT NOT NULL DEFAULT '',
  is_invoice_payment BOOLEAN NOT NULL DEFAULT FALSE,
  linked_invoice_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Orçamentos Mensais
CREATE TABLE IF NOT EXISTS public.monthly_budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  month CHAR(7) NOT NULL, -- YYYY-MM
  overall_limit_cents BIGINT NOT NULL DEFAULT 0,
  category_limits JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, month)
);

-- 5. Status das Recomendações (Economize Mais)
CREATE TABLE IF NOT EXISTS public.recommendation_states (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  recommendation_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pendente', 'em_andamento', 'concluida', 'nao_aplicavel')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, recommendation_key)
);

-- 6. Metas Financeiras
CREATE TABLE IF NOT EXISTS public.financial_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  target_cents BIGINT NOT NULL CHECK (target_cents > 0),
  current_cents BIGINT NOT NULL DEFAULT 0 CHECK (current_cents >= 0),
  start_date DATE NOT NULL,
  deadline_date DATE NOT NULL,
  priority TEXT NOT NULL DEFAULT 'media' CHECK (priority IN ('alta', 'media', 'baixa')),
  category TEXT NOT NULL DEFAULT 'Objetivo',
  contributions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Reserva de Emergência
CREATE TABLE IF NOT EXISTS public.emergency_reserves (
  user_id UUID PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  monthly_essential_expenses_cents BIGINT NOT NULL DEFAULT 0,
  coverage_months INTEGER NOT NULL DEFAULT 6 CHECK (coverage_months IN (3, 6, 9, 12)),
  current_reserve_cents BIGINT NOT NULL DEFAULT 0,
  planned_monthly_contribution_cents BIGINT NOT NULL DEFAULT 0,
  history JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Investimentos
CREATE TABLE IF NOT EXISTS public.investments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  asset_class TEXT NOT NULL CHECK (asset_class IN ('renda_fixa', 'acoes', 'fiis', 'etfs', 'tesouro_direto', 'criptomoedas', 'outros')),
  quantity NUMERIC(18, 6) NOT NULL DEFAULT 0,
  average_price_cents BIGINT NOT NULL DEFAULT 0,
  invested_cents BIGINT NOT NULL DEFAULT 0,
  current_value_cents BIGINT NOT NULL DEFAULT 0,
  last_manual_update DATE NOT NULL,
  application_date DATE NOT NULL,
  notes TEXT DEFAULT '',
  movements JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Cartões de Crédito
CREATE TABLE IF NOT EXISTS public.credit_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT 'Mastercard',
  color TEXT NOT NULL DEFAULT '#1E293B',
  limit_cents BIGINT NOT NULL CHECK (limit_cents >= 0),
  closing_day INTEGER NOT NULL CHECK (closing_day BETWEEN 1 AND 31),
  due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Compras Parceladas no Cartão
CREATE TABLE IF NOT EXISTS public.card_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  card_id UUID NOT NULL REFERENCES public.credit_cards(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  total_cents BIGINT NOT NULL CHECK (total_cents > 0),
  installments INTEGER NOT NULL CHECK (installments BETWEEN 1 AND 48),
  purchase_date DATE NOT NULL,
  first_invoice_month CHAR(7) NOT NULL,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Faturas Pagas
CREATE TABLE IF NOT EXISTS public.paid_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  invoice_key TEXT NOT NULL,
  card_id UUID NOT NULL REFERENCES public.credit_cards(id) ON DELETE CASCADE,
  month CHAR(7) NOT NULL,
  paid_date DATE NOT NULL,
  amount_cents BIGINT NOT NULL,
  UNIQUE (user_id, invoice_key)
);

-- ============================================================================
-- TRIGGER DE CRIAÇÃO DE CONTA ZERADA (sem nenhum dado mockado)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, name, email, monthly_income_cents, initial_balance_cents)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.email,
    0,
    0
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.emergency_reserves (user_id, monthly_essential_expenses_cents, coverage_months, current_reserve_cents)
  VALUES (NEW.id, 0, 6, 0)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) — Isolamento estrito por usuário autenticado
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE public.custom_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_categories FORCE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_budgets FORCE ROW LEVEL SECURITY;
ALTER TABLE public.recommendation_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recommendation_states FORCE ROW LEVEL SECURITY;
ALTER TABLE public.financial_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_goals FORCE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_reserves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_reserves FORCE ROW LEVEL SECURITY;
ALTER TABLE public.investments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.credit_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_cards FORCE ROW LEVEL SECURITY;
ALTER TABLE public.card_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.card_purchases FORCE ROW LEVEL SECURITY;
ALTER TABLE public.paid_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paid_invoices FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Usuário acessa apenas o próprio perfil" ON public.profiles;
CREATE POLICY "Usuário acessa apenas o próprio perfil"
  ON public.profiles FOR ALL TO authenticated
  USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Usuário acessa apenas suas categorias" ON public.custom_categories;
CREATE POLICY "Usuário acessa apenas suas categorias"
  ON public.custom_categories FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Usuário acessa apenas suas transações" ON public.transactions;
CREATE POLICY "Usuário acessa apenas suas transações"
  ON public.transactions FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Usuário acessa apenas seus orçamentos" ON public.monthly_budgets;
CREATE POLICY "Usuário acessa apenas seus orçamentos"
  ON public.monthly_budgets FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Usuário acessa apenas suas recomendações" ON public.recommendation_states;
CREATE POLICY "Usuário acessa apenas suas recomendações"
  ON public.recommendation_states FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Usuário acessa apenas suas metas" ON public.financial_goals;
CREATE POLICY "Usuário acessa apenas suas metas"
  ON public.financial_goals FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Usuário acessa apenas sua reserva" ON public.emergency_reserves;
CREATE POLICY "Usuário acessa apenas sua reserva"
  ON public.emergency_reserves FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Usuário acessa apenas seus investimentos" ON public.investments;
CREATE POLICY "Usuário acessa apenas seus investimentos"
  ON public.investments FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Usuário acessa apenas seus cartões" ON public.credit_cards;
CREATE POLICY "Usuário acessa apenas seus cartões"
  ON public.credit_cards FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Usuário acessa apenas suas compras no cartão" ON public.card_purchases;
CREATE POLICY "Usuário acessa apenas suas compras no cartão"
  ON public.card_purchases FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Usuário acessa apenas suas faturas pagas" ON public.paid_invoices;
CREATE POLICY "Usuário acessa apenas suas faturas pagas"
  ON public.paid_invoices FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 12. Snapshot consolidado de sincronização segura do workspace do usuário (RLS estrito)
CREATE TABLE IF NOT EXISTS public.user_financial_workspaces (
  user_id UUID PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_financial_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_financial_workspaces FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Usuário acessa apenas seu workspace financeiro" ON public.user_financial_workspaces;
CREATE POLICY "Usuário acessa apenas seu workspace financeiro"
  ON public.user_financial_workspaces FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Índices para performance em consultas por usuário e período
CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON public.transactions (user_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_card_purchases_user_card ON public.card_purchases (user_id, card_id);
CREATE INDEX IF NOT EXISTS idx_investments_user ON public.investments (user_id);
