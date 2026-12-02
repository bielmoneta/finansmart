-- ============================================================================
-- FinanSmart — Migração Aditiva: Ciclos de Fatura, Pagamentos Parciais/Integrais
-- e Validação Server-Side de Cartões de Crédito (100% Não Destrutiva)
-- ============================================================================

-- 1. Evolução aditiva em public.credit_cards (instituição, conta padrão, status ativo/inativo)
ALTER TABLE public.credit_cards
  ADD COLUMN IF NOT EXISTS institution TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS default_payment_account TEXT NOT NULL DEFAULT 'Conta corrente / Carteira',
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ativo'
    CHECK (status IN ('ativo', 'inativo'));

-- 2. Evolução aditiva em public.card_purchases (estorno/cancelamento preservando histórico)
ALTER TABLE public.card_purchases
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ativa'
    CHECK (status IN ('ativa', 'cancelada', 'estornada')),
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT NOT NULL DEFAULT '';

-- 3. Tabela normalizada de ciclos/snapshots de faturas (separa mês de referência, fechamento e vencimento)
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

-- 4. Tabela normalizada de pagamentos de faturas (integrais, parciais e estornos com histórico)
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

-- 5. Privilégios mínimos, RLS + FORCE RLS e imutabilidade de user_id nas novas tabelas
REVOKE ALL ON public.card_invoices, public.invoice_payments FROM anon, PUBLIC;
REVOKE TRUNCATE, TRIGGER, REFERENCES ON public.card_invoices, public.invoice_payments FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.card_invoices, public.invoice_payments TO authenticated;

ALTER TABLE public.card_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.card_invoices FORCE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_payments FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'card_invoices'
  ) THEN
    CREATE POLICY "Usuário acessa apenas suas faturas"
      ON public.card_invoices FOR ALL TO authenticated
      USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'invoice_payments'
  ) THEN
    CREATE POLICY "Usuário acessa apenas seus pagamentos de fatura"
      ON public.invoice_payments FOR ALL TO authenticated
      USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
  END IF;
END $$;

CREATE TRIGGER trg_immutable_owner_card_invoices
  BEFORE UPDATE ON public.card_invoices
  FOR EACH ROW EXECUTE FUNCTION public.prevent_owner_reassignment();

CREATE TRIGGER trg_immutable_owner_invoice_payments
  BEFORE UPDATE ON public.invoice_payments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_owner_reassignment();

-- 6. Índices por usuário, cartão, período e vencimento
CREATE INDEX IF NOT EXISTS idx_card_invoices_user_card_ref
  ON public.card_invoices (user_id, card_id, reference_month DESC);
CREATE INDEX IF NOT EXISTS idx_card_invoices_user_due
  ON public.card_invoices (user_id, due_date);
CREATE INDEX IF NOT EXISTS idx_invoice_payments_user_card_ref
  ON public.invoice_payments (user_id, card_id, reference_month);
CREATE INDEX IF NOT EXISTS idx_invoice_payments_user_paid_date
  ON public.invoice_payments (user_id, paid_date DESC);

-- 7. Validação server-side de integridade financeira de cartões/faturas no workspace JSONB ativo
CREATE OR REPLACE FUNCTION public.validate_workspace_cards_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_card JSONB;
  v_purchase JSONB;
  v_payment JSONB;
  v_closing INTEGER;
  v_due INTEGER;
  v_limit BIGINT;
  v_total BIGINT;
  v_inst INTEGER;
  v_pay_amt BIGINT;
BEGIN
  IF NEW.payload ? 'creditCards' AND jsonb_typeof(NEW.payload->'creditCards') = 'array' THEN
    FOR v_card IN SELECT * FROM jsonb_array_elements(NEW.payload->'creditCards')
    LOOP
      v_closing := COALESCE((v_card->>'closingDay')::INTEGER, 0);
      v_due := COALESCE((v_card->>'dueDay')::INTEGER, 0);
      v_limit := COALESCE((v_card->>'limitCents')::BIGINT, 0);
      IF v_closing < 1 OR v_closing > 31 OR v_due < 1 OR v_due > 31 THEN
        RAISE EXCEPTION 'Dia de fechamento e vencimento do cartão devem estar entre 1 e 31'
          USING ERRCODE = '23514';
      END IF;
      IF v_limit <= 0 THEN
        RAISE EXCEPTION 'Limite total do cartão deve ser maior que zero'
          USING ERRCODE = '23514';
      END IF;
    END LOOP;
  END IF;

  IF NEW.payload ? 'cardPurchases' AND jsonb_typeof(NEW.payload->'cardPurchases') = 'array' THEN
    FOR v_purchase IN SELECT * FROM jsonb_array_elements(NEW.payload->'cardPurchases')
    LOOP
      v_total := COALESCE((v_purchase->>'totalCents')::BIGINT, 0);
      v_inst := COALESCE((v_purchase->>'installments')::INTEGER, 0);
      IF v_total <= 0 THEN
        RAISE EXCEPTION 'Valor total da compra no cartão deve ser maior que zero'
          USING ERRCODE = '23514';
      END IF;
      IF v_inst < 1 OR v_inst > 48 THEN
        RAISE EXCEPTION 'Número de parcelas deve estar entre 1 e 48'
          USING ERRCODE = '23514';
      END IF;
    END LOOP;
  END IF;

  IF NEW.payload ? 'invoicePayments' AND jsonb_typeof(NEW.payload->'invoicePayments') = 'array' THEN
    FOR v_payment IN SELECT * FROM jsonb_array_elements(NEW.payload->'invoicePayments')
    LOOP
      v_pay_amt := COALESCE((v_payment->>'amountCents')::BIGINT, 0);
      IF v_pay_amt <= 0 THEN
        RAISE EXCEPTION 'Valor do pagamento de fatura deve ser positivo'
          USING ERRCODE = '23514';
      END IF;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.validate_workspace_cards_integrity() FROM PUBLIC, anon;

CREATE TRIGGER trg_validate_workspace_cards_integrity
  BEFORE INSERT OR UPDATE ON public.user_financial_workspaces
  FOR EACH ROW EXECUTE FUNCTION public.validate_workspace_cards_integrity();
