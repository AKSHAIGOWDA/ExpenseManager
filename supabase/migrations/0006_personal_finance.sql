-- 0006_personal_finance.sql
-- Personal Finance & Expense Management Module ("My Finance")
-- Strictly private per user (RLS: user_id = auth.uid() ONLY). Never exposed to group members.
-- All monetary amounts are stored in integer paise (BIGINT): 1 INR = 100 paise.

-- 1. USER FINANCIAL PROFILES
CREATE TABLE IF NOT EXISTS public.user_financial_profiles (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  opening_balance_paise BIGINT NOT NULL DEFAULT 0,
  opening_balance_month TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM'),
  carry_forward_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  monthly_savings_goal_paise BIGINT NOT NULL DEFAULT 0 CHECK (monthly_savings_goal_paise >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_user_financial_profiles_updated_at
  BEFORE UPDATE ON public.user_financial_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. EXPENSE CATEGORIES (System defaults + per-user custom categories)
CREATE TABLE IF NOT EXISTS public.expense_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 50),
  icon TEXT NOT NULL DEFAULT 'tag',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_expense_categories_unique_name
  ON public.expense_categories (COALESCE(user_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(trim(name)));

CREATE TRIGGER trg_expense_categories_updated_at
  BEFORE UPDATE ON public.expense_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Seed default personal expense categories (system-wide, user_id IS NULL)
INSERT INTO public.expense_categories (user_id, name, icon, is_default)
VALUES
  (NULL, 'Food', 'utensils', TRUE),
  (NULL, 'Groceries', 'shopping-cart', TRUE),
  (NULL, 'Transport', 'car', TRUE),
  (NULL, 'Petrol', 'fuel', TRUE),
  (NULL, 'Shopping', 'shopping-bag', TRUE),
  (NULL, 'Rent', 'home', TRUE),
  (NULL, 'Bills', 'file-text', TRUE),
  (NULL, 'Utilities', 'zap', TRUE),
  (NULL, 'Entertainment', 'film', TRUE),
  (NULL, 'Health', 'heart-pulse', TRUE),
  (NULL, 'Fitness', 'dumbbell', TRUE),
  (NULL, 'Travel', 'plane', TRUE),
  (NULL, 'Education', 'graduation-cap', TRUE),
  (NULL, 'Miscellaneous', 'tag', TRUE)
ON CONFLICT DO NOTHING;

-- 3. INCOME TRANSACTIONS
CREATE TABLE IF NOT EXISTS public.income_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  source TEXT NOT NULL CHECK (source IN (
    'Monthly salary',
    'Bonus',
    'Incentives',
    'Freelance income',
    'Other income'
  )),
  credit_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  description TEXT DEFAULT '',
  is_recurring BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_income_transactions_user_date
  ON public.income_transactions(user_id, credit_date DESC);

CREATE TRIGGER trg_income_transactions_updated_at
  BEFORE UPDATE ON public.income_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. RECURRING TRANSACTIONS (placed before personal_expenses so FK works cleanly)
CREATE TABLE IF NOT EXISTS public.recurring_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('income', 'expense')),
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 120),
  category_or_source TEXT NOT NULL CHECK (char_length(trim(category_or_source)) BETWEEN 1 AND 60),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  payment_method TEXT NOT NULL DEFAULT 'UPI' CHECK (payment_method IN ('UPI', 'Cash', 'Card', 'Bank transfer', 'Other')),
  interval_type TEXT NOT NULL CHECK (interval_type IN ('monthly', 'weekly', 'custom')),
  custom_interval_days INTEGER CHECK (custom_interval_days IS NULL OR custom_interval_days > 0),
  next_run_date DATE NOT NULL,
  last_run_date DATE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_recurring_transactions_user_active
  ON public.recurring_transactions(user_id, is_active, next_run_date);

CREATE TRIGGER trg_recurring_transactions_updated_at
  BEFORE UPDATE ON public.recurring_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. PERSONAL EXPENSES
CREATE TABLE IF NOT EXISTS public.personal_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  description TEXT NOT NULL CHECK (char_length(trim(description)) BETWEEN 1 AND 160),
  category TEXT NOT NULL CHECK (char_length(trim(category)) BETWEEN 1 AND 50),
  expense_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  payment_method TEXT NOT NULL DEFAULT 'UPI' CHECK (payment_method IN ('UPI', 'Cash', 'Card', 'Bank transfer', 'Other')),
  notes TEXT DEFAULT '',
  recurring_transaction_id UUID REFERENCES public.recurring_transactions(id) ON DELETE SET NULL,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_personal_expenses_user_date
  ON public.personal_expenses(user_id, expense_date DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_personal_expenses_user_cat
  ON public.personal_expenses(user_id, category) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_personal_expenses_updated_at
  BEFORE UPDATE ON public.personal_expenses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. MONTHLY BUDGETS
CREATE TABLE IF NOT EXISTS public.monthly_budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (char_length(trim(category)) BETWEEN 1 AND 50),
  month_key TEXT NOT NULL CHECK (month_key ~ '^\d{4}-\d{2}$'),
  limit_paise BIGINT NOT NULL CHECK (limit_paise > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, category, month_key)
);

CREATE INDEX IF NOT EXISTS idx_monthly_budgets_user_month
  ON public.monthly_budgets(user_id, month_key);

CREATE TRIGGER trg_monthly_budgets_updated_at
  BEFORE UPDATE ON public.monthly_budgets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. LINKED FINANCE GROUPS
CREATE TABLE IF NOT EXISTS public.linked_finance_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  linked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, group_id)
);

CREATE INDEX IF NOT EXISTS idx_linked_finance_groups_user
  ON public.linked_finance_groups(user_id, is_active);

CREATE TRIGGER trg_linked_finance_groups_updated_at
  BEFORE UPDATE ON public.linked_finance_groups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. SYNCED GROUP TRANSACTIONS (keyed by original expense/settlement ID, zero duplication)
CREATE TABLE IF NOT EXISTS public.synced_group_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL CHECK (source_type IN ('expense', 'settlement')),
  source_expense_id UUID REFERENCES public.expenses(id) ON DELETE CASCADE,
  source_settlement_id UUID REFERENCES public.settlements(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Other',
  transaction_date TIMESTAMPTZ NOT NULL,
  total_amount_paise BIGINT NOT NULL DEFAULT 0,
  paid_by_user_paise BIGINT NOT NULL DEFAULT 0,
  user_share_paise BIGINT NOT NULL DEFAULT 0,
  owed_to_user_paise BIGINT NOT NULL DEFAULT 0,
  user_owes_paise BIGINT NOT NULL DEFAULT 0,
  settlement_direction TEXT NOT NULL DEFAULT 'none' CHECK (settlement_direction IN ('received', 'paid', 'none')),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_synced_source_exactly_one CHECK (
    (source_type = 'expense' AND source_expense_id IS NOT NULL AND source_settlement_id IS NULL) OR
    (source_type = 'settlement' AND source_settlement_id IS NOT NULL AND source_expense_id IS NULL)
  ),
  UNIQUE (user_id, source_expense_id),
  UNIQUE (user_id, source_settlement_id)
);

CREATE INDEX IF NOT EXISTS idx_synced_group_tx_user_group
  ON public.synced_group_transactions(user_id, group_id, transaction_date DESC) WHERE is_deleted = FALSE;

CREATE TRIGGER trg_synced_group_transactions_updated_at
  BEFORE UPDATE ON public.synced_group_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 9. FINANCIAL MONTHLY SUMMARIES
CREATE TABLE IF NOT EXISTS public.financial_monthly_summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  month_key TEXT NOT NULL CHECK (month_key ~ '^\d{4}-\d{2}$'),
  opening_balance_paise BIGINT NOT NULL DEFAULT 0,
  total_income_paise BIGINT NOT NULL DEFAULT 0,
  personal_expenses_paise BIGINT NOT NULL DEFAULT 0,
  group_share_paise BIGINT NOT NULL DEFAULT 0,
  actual_group_paid_paise BIGINT NOT NULL DEFAULT 0,
  settlements_received_paise BIGINT NOT NULL DEFAULT 0,
  settlements_paid_paise BIGINT NOT NULL DEFAULT 0,
  closing_balance_paise BIGINT NOT NULL DEFAULT 0,
  savings_paise BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, month_key)
);

CREATE TRIGGER trg_financial_monthly_summaries_updated_at
  BEFORE UPDATE ON public.financial_monthly_summaries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- ROW LEVEL SECURITY (Strictly Private: user_id = auth.uid() ONLY)
-- ============================================================================
ALTER TABLE public.user_financial_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.income_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personal_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.linked_finance_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.synced_group_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_monthly_summaries ENABLE ROW LEVEL SECURITY;

-- user_financial_profiles
CREATE POLICY ufp_select_own ON public.user_financial_profiles FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY ufp_insert_own ON public.user_financial_profiles FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY ufp_update_own ON public.user_financial_profiles FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- expense_categories (read system defaults + own; write own only)
CREATE POLICY ec_select_visible ON public.expense_categories FOR SELECT TO authenticated USING (user_id IS NULL OR user_id = auth.uid());
CREATE POLICY ec_insert_own ON public.expense_categories FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND is_default = FALSE);
CREATE POLICY ec_delete_own ON public.expense_categories FOR DELETE TO authenticated USING (user_id = auth.uid() AND is_default = FALSE);

-- income_transactions
CREATE POLICY inc_all_own ON public.income_transactions FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- recurring_transactions
CREATE POLICY rec_all_own ON public.recurring_transactions FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- personal_expenses
CREATE POLICY pe_all_own ON public.personal_expenses FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- monthly_budgets
CREATE POLICY mb_all_own ON public.monthly_budgets FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- linked_finance_groups (must also be active member of the group to link)
CREATE POLICY lfg_select_own ON public.linked_finance_groups FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY lfg_insert_own ON public.linked_finance_groups FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND public.is_active_group_member(group_id));
CREATE POLICY lfg_update_own ON public.linked_finance_groups FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY lfg_delete_own ON public.linked_finance_groups FOR DELETE TO authenticated USING (user_id = auth.uid());

-- synced_group_transactions
CREATE POLICY sgt_all_own ON public.synced_group_transactions FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- financial_monthly_summaries
CREATE POLICY fms_all_own ON public.financial_monthly_summaries FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- ============================================================================
-- GROUP SYNC ENGINE (Idempotent Upsert + Triggers on expenses & settlements)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.sync_expense_for_linked_users(p_expense_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_exp public.expenses%ROWTYPE;
  v_link RECORD;
  v_paid BIGINT;
  v_share BIGINT;
  v_owed_to BIGINT;
  v_owes BIGINT;
BEGIN
  SELECT * INTO v_exp FROM public.expenses WHERE id = p_expense_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  FOR v_link IN
    SELECT lfg.user_id
    FROM public.linked_finance_groups lfg
    JOIN public.group_members gm
      ON gm.group_id = lfg.group_id AND gm.user_id = lfg.user_id AND gm.status = 'active'
    WHERE lfg.group_id = v_exp.group_id
      AND lfg.is_active = TRUE
  LOOP
    v_paid := CASE WHEN v_exp.paid_by = v_link.user_id THEN v_exp.amount_paise ELSE 0 END;
    SELECT COALESCE(es.share_paise, 0) INTO v_share
    FROM public.expense_splits es
    WHERE es.expense_id = v_exp.id AND es.user_id = v_link.user_id;
    v_share := COALESCE(v_share, 0);

    IF v_paid > v_share THEN
      v_owed_to := v_paid - v_share;
      v_owes := 0;
    ELSIF v_share > v_paid THEN
      v_owed_to := 0;
      v_owes := v_share - v_paid;
    ELSE
      v_owed_to := 0;
      v_owes := 0;
    END IF;

    INSERT INTO public.synced_group_transactions (
      user_id, group_id, source_type, source_expense_id,
      title, category, transaction_date,
      total_amount_paise, paid_by_user_paise, user_share_paise,
      owed_to_user_paise, user_owes_paise, settlement_direction, is_deleted
    )
    VALUES (
      v_link.user_id, v_exp.group_id, 'expense', v_exp.id,
      v_exp.title, v_exp.category, v_exp.expense_date,
      v_exp.amount_paise, v_paid, v_share,
      v_owed_to, v_owes, 'none', (v_exp.deleted_at IS NOT NULL)
    )
    ON CONFLICT (user_id, source_expense_id) DO UPDATE SET
      title = EXCLUDED.title,
      category = EXCLUDED.category,
      transaction_date = EXCLUDED.transaction_date,
      total_amount_paise = EXCLUDED.total_amount_paise,
      paid_by_user_paise = EXCLUDED.paid_by_user_paise,
      user_share_paise = EXCLUDED.user_share_paise,
      owed_to_user_paise = EXCLUDED.owed_to_user_paise,
      user_owes_paise = EXCLUDED.user_owes_paise,
      is_deleted = EXCLUDED.is_deleted,
      updated_at = now();
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_settlement_for_linked_users(p_settlement_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_st public.settlements%ROWTYPE;
  v_link RECORD;
  v_dir TEXT;
  v_paid BIGINT;
BEGIN
  SELECT * INTO v_st FROM public.settlements WHERE id = p_settlement_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  FOR v_link IN
    SELECT lfg.user_id
    FROM public.linked_finance_groups lfg
    JOIN public.group_members gm
      ON gm.group_id = lfg.group_id AND gm.user_id = lfg.user_id AND gm.status = 'active'
    WHERE lfg.group_id = v_st.group_id
      AND lfg.is_active = TRUE
  LOOP
    IF v_st.from_user_id = v_link.user_id THEN
      v_dir := 'paid';
      v_paid := v_st.amount_paise;
    ELSIF v_st.to_user_id = v_link.user_id THEN
      v_dir := 'received';
      v_paid := 0;
    ELSE
      v_dir := 'none';
      v_paid := 0;
    END IF;

    INSERT INTO public.synced_group_transactions (
      user_id, group_id, source_type, source_settlement_id,
      title, category, transaction_date,
      total_amount_paise, paid_by_user_paise, user_share_paise,
      owed_to_user_paise, user_owes_paise, settlement_direction, is_deleted
    )
    VALUES (
      v_link.user_id, v_st.group_id, 'settlement', v_st.id,
      CASE WHEN v_dir = 'paid' THEN 'Settlement Paid' WHEN v_dir = 'received' THEN 'Settlement Received' ELSE 'Group Settlement' END,
      'Settlement', v_st.settled_at,
      v_st.amount_paise, v_paid, 0,
      0, 0, v_dir, (v_st.status <> 'completed')
    )
    ON CONFLICT (user_id, source_settlement_id) DO UPDATE SET
      title = EXCLUDED.title,
      transaction_date = EXCLUDED.transaction_date,
      total_amount_paise = EXCLUDED.total_amount_paise,
      paid_by_user_paise = EXCLUDED.paid_by_user_paise,
      settlement_direction = EXCLUDED.settlement_direction,
      is_deleted = EXCLUDED.is_deleted,
      updated_at = now();
  END LOOP;
END;
$$;

-- Triggers on expenses, expense_splits, settlements for automatic real-time sync
CREATE OR REPLACE FUNCTION public.trg_fn_sync_expense()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.sync_expense_for_linked_users(NEW.id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_expenses_sync_finance ON public.expenses;
CREATE TRIGGER trg_expenses_sync_finance
  AFTER INSERT OR UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_sync_expense();

CREATE OR REPLACE FUNCTION public.trg_fn_sync_expense_split()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.sync_expense_for_linked_users(COALESCE(NEW.expense_id, OLD.expense_id));
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_expense_splits_sync_finance ON public.expense_splits;
CREATE TRIGGER trg_expense_splits_sync_finance
  AFTER INSERT OR UPDATE OR DELETE ON public.expense_splits
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_sync_expense_split();

CREATE OR REPLACE FUNCTION public.trg_fn_sync_settlement()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.sync_settlement_for_linked_users(NEW.id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_settlements_sync_finance ON public.settlements;
CREATE TRIGGER trg_settlements_sync_finance
  AFTER INSERT OR UPDATE ON public.settlements
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_sync_settlement();

-- RPC: Sync all existing expenses & settlements for the calling user in a linked group
CREATE OR REPLACE FUNCTION public.sync_user_linked_group_tx(p_group_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_count INTEGER := 0;
  v_exp_id UUID;
  v_st_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_active_group_member(p_group_id) THEN
    RAISE EXCEPTION 'Not an active member of this group';
  END IF;

  INSERT INTO public.linked_finance_groups (user_id, group_id, is_active)
  VALUES (v_uid, p_group_id, TRUE)
  ON CONFLICT (user_id, group_id) DO UPDATE SET
    is_active = TRUE,
    linked_at = now(),
    updated_at = now();

  FOR v_exp_id IN SELECT id FROM public.expenses WHERE group_id = p_group_id LOOP
    PERFORM public.sync_expense_for_linked_users(v_exp_id);
    v_count := v_count + 1;
  END LOOP;

  FOR v_st_id IN SELECT id FROM public.settlements WHERE group_id = p_group_id LOOP
    PERFORM public.sync_settlement_for_linked_users(v_st_id);
    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- Grants for authenticated & service_role
GRANT ALL ON
  public.user_financial_profiles,
  public.expense_categories,
  public.income_transactions,
  public.recurring_transactions,
  public.personal_expenses,
  public.monthly_budgets,
  public.linked_finance_groups,
  public.synced_group_transactions,
  public.financial_monthly_summaries
TO service_role;

GRANT SELECT, INSERT, UPDATE ON public.user_financial_profiles TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.expense_categories TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.income_transactions,
  public.recurring_transactions,
  public.personal_expenses,
  public.monthly_budgets,
  public.linked_finance_groups,
  public.synced_group_transactions,
  public.financial_monthly_summaries
TO authenticated;

GRANT EXECUTE ON FUNCTION public.sync_user_linked_group_tx(UUID) TO authenticated;

-- Enable Realtime for personal finance tables
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.user_financial_profiles;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.income_transactions;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.personal_expenses;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.monthly_budgets;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.recurring_transactions;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.linked_finance_groups;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.synced_group_transactions;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
