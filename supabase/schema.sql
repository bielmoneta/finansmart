-- ============================================================================
-- FinanSmart — Schema PostgreSQL + Row Level Security (Supabase Ready)
-- Todos os valores financeiros utilizam BIGINT (centavos inteiros) para precisão
-- decimal exata. Novas contas iniciam 100% zeradas e isoladas via auth.uid().
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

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

CREATE TABLE IF NOT EXISTS public.custom_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  color TEXT NOT NULL DEFAULT '#3B82F6',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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

CREATE TABLE IF NOT EXISTS public.monthly_budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  month CHAR(7) NOT NULL,
  overall_limit_cents BIGINT NOT NULL DEFAULT 0,
  category_limits JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, month)
);

CREATE TABLE IF NOT EXISTS public.recommendation_states (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  recommendation_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pendente', 'em_andamento', 'concluida', 'nao_aplicavel')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, recommendation_key)
);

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

CREATE TABLE IF NOT EXISTS public.emergency_reserves (
  user_id UUID PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  monthly_essential_expenses_cents BIGINT NOT NULL DEFAULT 0,
  coverage_months INTEGER NOT NULL DEFAULT 6 CHECK (coverage_months IN (3, 6, 9, 12)),
  current_reserve_cents BIGINT NOT NULL DEFAULT 0,
  planned_monthly_contribution_cents BIGINT NOT NULL DEFAULT 0,
  history JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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

CREATE TABLE IF NOT EXISTS public.credit_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  institution TEXT NOT NULL DEFAULT '',
  brand TEXT NOT NULL DEFAULT 'Mastercard',
  color TEXT NOT NULL DEFAULT '#1E293B',
  limit_cents BIGINT NOT NULL CHECK (limit_cents > 0),
  closing_day INTEGER NOT NULL CHECK (closing_day BETWEEN 1 AND 31),
  due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  default_payment_account TEXT NOT NULL DEFAULT 'Conta corrente / Carteira',
  status TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
  status TEXT NOT NULL DEFAULT 'ativa' CHECK (status IN ('ativa', 'cancelada', 'estornada')),
  cancelled_at TIMESTAMPTZ,
  cancel_reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.card_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  card_id UUID NOT NULL REFERENCES public.credit_cards(id) ON DELETE CASCADE,
  reference_month CHAR(7) NOT NULL CHECK (reference_month ~ '^\d{4}-\d{2}$'),
  closing_day INTEGER NOT NULL CHECK (closing_day BETWEEN 1 AND 31),
  due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  closing_date DATE NOT NULL,
  due_date DATE NOT NULL,
  charges_cents BIGINT NOT NULL DEFAULT 0 CHECK (charges_cents >= 0),
  locked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, card_id, reference_month)
);

CREATE TABLE IF NOT EXISTS public.invoice_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  card_id UUID NOT NULL REFERENCES public.credit_cards(id) ON DELETE CASCADE,
  invoice_id UUID REFERENCES public.card_invoices(id) ON DELETE SET NULL,
  invoice_key TEXT NOT NULL,
  reference_month CHAR(7) NOT NULL CHECK (reference_month ~ '^\d{4}-\d{2}$'),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  paid_date DATE NOT NULL,
  source_account TEXT NOT NULL DEFAULT 'Conta corrente / Carteira',
  notes TEXT NOT NULL DEFAULT '',
  reversed_at TIMESTAMPTZ,
  reversal_reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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

CREATE TABLE IF NOT EXISTS public.user_financial_workspaces (
  user_id UUID PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_workspace_payload_object CHECK (jsonb_typeof(payload) = 'object'),
  CONSTRAINT chk_workspace_payload_size CHECK (octet_length(payload::text) <= 2097152),
  CONSTRAINT chk_workspace_owner_consistency CHECK (
    (NOT (payload ? 'ownerUserId')) OR (payload->>'ownerUserId' = user_id::text)
  )
);

-- Triggers de imutabilidade de propriedade (impedem reatribuição de user_id / profiles.id em UPDATE)
CREATE OR REPLACE FUNCTION public.prevent_owner_reassignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Reatribuição de proprietário (user_id) não permitida'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.prevent_owner_reassignment() FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.prevent_profile_id_reassignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Reatribuição de identificador de perfil não permitida'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.prevent_profile_id_reassignment() FROM PUBLIC, anon;

CREATE TRIGGER trg_immutable_owner_profiles
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_id_reassignment();
CREATE TRIGGER trg_immutable_owner_workspaces
  BEFORE UPDATE ON public.user_financial_workspaces
  FOR EACH ROW EXECUTE FUNCTION public.prevent_owner_reassignment();
CREATE TRIGGER trg_immutable_owner_transactions
  BEFORE UPDATE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.prevent_owner_reassignment();
CREATE TRIGGER trg_immutable_owner_custom_categories
  BEFORE UPDATE ON public.custom_categories
  FOR EACH ROW EXECUTE FUNCTION public.prevent_owner_reassignment();
CREATE TRIGGER trg_immutable_owner_monthly_budgets
  BEFORE UPDATE ON public.monthly_budgets
  FOR EACH ROW EXECUTE FUNCTION public.prevent_owner_reassignment();
CREATE TRIGGER trg_immutable_owner_recommendation_states
  BEFORE UPDATE ON public.recommendation_states
  FOR EACH ROW EXECUTE FUNCTION public.prevent_owner_reassignment();
CREATE TRIGGER trg_immutable_owner_financial_goals
  BEFORE UPDATE ON public.financial_goals
  FOR EACH ROW EXECUTE FUNCTION public.prevent_owner_reassignment();
CREATE TRIGGER trg_immutable_owner_emergency_reserves
  BEFORE UPDATE ON public.emergency_reserves
  FOR EACH ROW EXECUTE FUNCTION public.prevent_owner_reassignment();
CREATE TRIGGER trg_immutable_owner_investments
  BEFORE UPDATE ON public.investments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_owner_reassignment();
CREATE TRIGGER trg_immutable_owner_credit_cards
  BEFORE UPDATE ON public.credit_cards
  FOR EACH ROW EXECUTE FUNCTION public.prevent_owner_reassignment();
CREATE TRIGGER trg_immutable_owner_card_purchases
  BEFORE UPDATE ON public.card_purchases
  FOR EACH ROW EXECUTE FUNCTION public.prevent_owner_reassignment();
CREATE TRIGGER trg_immutable_owner_paid_invoices
  BEFORE UPDATE ON public.paid_invoices
  FOR EACH ROW EXECUTE FUNCTION public.prevent_owner_reassignment();

-- Trigger de inicialização de conta 100% zerada (sem exposição via RPC)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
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

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

REVOKE ALL ON public.profiles, public.custom_categories, public.transactions, public.monthly_budgets,
  public.recommendation_states, public.financial_goals, public.emergency_reserves, public.investments,
  public.credit_cards, public.card_purchases, public.card_invoices, public.invoice_payments,
  public.paid_invoices, public.user_financial_workspaces
  FROM anon, PUBLIC;

REVOKE TRUNCATE, TRIGGER, REFERENCES ON public.profiles, public.custom_categories, public.transactions,
  public.monthly_budgets, public.recommendation_states, public.financial_goals, public.emergency_reserves,
  public.investments, public.credit_cards, public.card_purchases, public.card_invoices,
  public.invoice_payments, public.paid_invoices, public.user_financial_workspaces FROM authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLES FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles, public.custom_categories, public.transactions,
  public.monthly_budgets, public.recommendation_states, public.financial_goals, public.emergency_reserves,
  public.investments, public.credit_cards, public.card_purchases, public.card_invoices,
  public.invoice_payments, public.paid_invoices, public.user_financial_workspaces TO authenticated;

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
ALTER TABLE public.card_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.card_invoices FORCE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_payments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.paid_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paid_invoices FORCE ROW LEVEL SECURITY;
ALTER TABLE public.user_financial_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_financial_workspaces FORCE ROW LEVEL SECURITY;

CREATE POLICY "Usuário acessa apenas o próprio perfil"
  ON public.profiles FOR ALL TO authenticated
  USING ((select auth.uid()) = id) WITH CHECK ((select auth.uid()) = id);

CREATE POLICY "Usuário acessa apenas suas categorias"
  ON public.custom_categories FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Usuário acessa apenas suas transações"
  ON public.transactions FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Usuário acessa apenas seus orçamentos"
  ON public.monthly_budgets FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Usuário acessa apenas suas recomendações"
  ON public.recommendation_states FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Usuário acessa apenas suas metas"
  ON public.financial_goals FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Usuário acessa apenas sua reserva"
  ON public.emergency_reserves FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Usuário acessa apenas seus investimentos"
  ON public.investments FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Usuário acessa apenas seus cartões"
  ON public.credit_cards FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Usuário acessa apenas suas compras no cartão"
  ON public.card_purchases FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Usuário acessa apenas suas faturas"
  ON public.card_invoices FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Usuário acessa apenas seus pagamentos de fatura"
  ON public.invoice_payments FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Usuário acessa apenas suas faturas pagas"
  ON public.paid_invoices FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Usuário acessa apenas seu workspace financeiro"
  ON public.user_financial_workspaces FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

CREATE INDEX IF NOT EXISTS idx_custom_categories_user ON public.custom_categories (user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON public.transactions (user_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_financial_goals_user ON public.financial_goals (user_id);
CREATE INDEX IF NOT EXISTS idx_investments_user ON public.investments (user_id);
CREATE INDEX IF NOT EXISTS idx_credit_cards_user ON public.credit_cards (user_id);
CREATE INDEX IF NOT EXISTS idx_card_purchases_user_card ON public.card_purchases (user_id, card_id);
CREATE INDEX IF NOT EXISTS idx_card_purchases_card ON public.card_purchases (card_id);
CREATE INDEX IF NOT EXISTS idx_card_invoices_user_card_ref ON public.card_invoices (user_id, card_id, reference_month DESC);
CREATE INDEX IF NOT EXISTS idx_card_invoices_user_due ON public.card_invoices (user_id, due_date);
CREATE INDEX IF NOT EXISTS idx_invoice_payments_user_card_ref ON public.invoice_payments (user_id, card_id, reference_month);
CREATE INDEX IF NOT EXISTS idx_invoice_payments_user_paid_date ON public.invoice_payments (user_id, paid_date DESC);
CREATE INDEX IF NOT EXISTS idx_paid_invoices_card ON public.paid_invoices (card_id);
