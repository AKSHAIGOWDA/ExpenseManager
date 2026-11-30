-- 0001_core_schema.sql
-- Core schema for Hisab (Private Expense Manager)
-- All monetary values are stored in integer paise (BIGINT): 1 INR = 100 paise.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Trigger helper to maintain updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. PROFILES
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 1),
  avatar_url TEXT,
  upi_id TEXT,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. GROUPS
CREATE TABLE public.groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  description TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Friends'
    CHECK (category IN ('Friends', 'Travel', 'Home', 'Events', 'Custom')),
  icon TEXT NOT NULL DEFAULT 'users',
  image_url TEXT,
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_groups_created_by ON public.groups(created_by);
CREATE INDEX idx_groups_archived ON public.groups(is_archived);

CREATE TRIGGER trg_groups_updated_at
  BEFORE UPDATE ON public.groups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. GROUP MEMBERS
CREATE TABLE public.group_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('creator', 'admin', 'member')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'removed', 'left')),
  invited_by UUID REFERENCES public.profiles(id),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  left_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (group_id, user_id)
);

CREATE INDEX idx_group_members_user_active ON public.group_members(user_id, group_id) WHERE status = 'active';
CREATE INDEX idx_group_members_group_active ON public.group_members(group_id) WHERE status = 'active';

CREATE TRIGGER trg_group_members_updated_at
  BEFORE UPDATE ON public.group_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. INVITATIONS (single-use, hashed token, expiring)
CREATE TABLE public.invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_type TEXT NOT NULL CHECK (invite_type IN ('platform', 'group')),
  group_id UUID REFERENCES public.groups(id) ON DELETE CASCADE,
  email TEXT,
  token_hash TEXT NOT NULL UNIQUE,
  invited_by UUID NOT NULL REFERENCES public.profiles(id),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'expired', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_by UUID REFERENCES public.profiles(id),
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_group_invite_has_group CHECK (
    (invite_type = 'group' AND group_id IS NOT NULL) OR
    (invite_type = 'platform')
  )
);

CREATE INDEX idx_invitations_group_status ON public.invitations(group_id, status);
CREATE INDEX idx_invitations_email ON public.invitations(lower(email));

CREATE TRIGGER trg_invitations_updated_at
  BEFORE UPDATE ON public.invitations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. EXPENSES
CREATE TABLE public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  client_request_id UUID UNIQUE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 120),
  description TEXT DEFAULT '',
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  category TEXT NOT NULL DEFAULT 'Other'
    CHECK (category IN (
      'Food and dining',
      'Groceries',
      'Transportation',
      'Shopping',
      'Accommodation',
      'Entertainment',
      'Utilities',
      'Travel',
      'Other'
    )),
  split_type TEXT NOT NULL CHECK (split_type IN ('equal', 'exact', 'percentage', 'custom')),
  paid_by UUID NOT NULL REFERENCES public.profiles(id),
  expense_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  receipt_path TEXT,
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  updated_by UUID REFERENCES public.profiles(id),
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ,
  deleted_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_expenses_group_active ON public.expenses(group_id, expense_date DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_expenses_paid_by ON public.expenses(paid_by) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_expenses_updated_at
  BEFORE UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. EXPENSE SPLITS
CREATE TABLE public.expense_splits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id UUID NOT NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id),
  share_paise BIGINT NOT NULL CHECK (share_paise >= 0),
  percentage_bps INTEGER CHECK (percentage_bps IS NULL OR (percentage_bps >= 0 AND percentage_bps <= 10000)),
  share_weight INTEGER CHECK (share_weight IS NULL OR share_weight >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (expense_id, user_id)
);

CREATE INDEX idx_expense_splits_expense ON public.expense_splits(expense_id);
CREATE INDEX idx_expense_splits_user ON public.expense_splits(user_id);

-- Supporting table: EXPENSE COMMENTS
CREATE TABLE public.expense_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id UUID NOT NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id),
  body TEXT NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 1000),
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_expense_comments_expense ON public.expense_comments(expense_id, created_at ASC) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_expense_comments_updated_at
  BEFORE UPDATE ON public.expense_comments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. SETTLEMENTS
CREATE TABLE public.settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  client_request_id UUID UNIQUE,
  from_user_id UUID NOT NULL REFERENCES public.profiles(id),
  to_user_id UUID NOT NULL REFERENCES public.profiles(id),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('UPI', 'Cash', 'Bank transfer', 'Other')),
  upi_reference TEXT,
  note TEXT DEFAULT '',
  settled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'cancelled')),
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  cancelled_at TIMESTAMPTZ,
  cancelled_by UUID REFERENCES public.profiles(id),
  cancellation_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_settlement_distinct_users CHECK (from_user_id <> to_user_id)
);

CREATE INDEX idx_settlements_group_date ON public.settlements(group_id, settled_at DESC);
CREATE INDEX idx_settlements_users ON public.settlements(from_user_id, to_user_id) WHERE status = 'completed';

CREATE TRIGGER trg_settlements_updated_at
  BEFORE UPDATE ON public.settlements
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. ACTIVITY LOGS (immutable audit trail)
CREATE TABLE public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID REFERENCES public.groups(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES public.profiles(id),
  action TEXT NOT NULL CHECK (action IN (
    'group_created',
    'group_updated',
    'group_archived',
    'invite_created',
    'member_joined',
    'member_left',
    'member_removed',
    'expense_created',
    'expense_updated',
    'expense_deleted',
    'comment_added',
    'settlement_recorded',
    'settlement_cancelled'
  )),
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_activity_logs_group_time ON public.activity_logs(group_id, created_at DESC);
CREATE INDEX idx_activity_logs_entity ON public.activity_logs(entity_type, entity_id);

-- 9. NOTIFICATIONS
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  group_id UUID REFERENCES public.groups(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id),
  activity_id UUID REFERENCES public.activity_logs(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);
-- 0002_rls_policies.sql
-- Strict Row Level Security across all tables.
-- Financial mutations & membership changes are routed exclusively through SECURITY DEFINER RPCs.

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Helper: check if current user is an active member of a group
CREATE OR REPLACE FUNCTION public.is_active_group_member(p_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.group_members gm
    WHERE gm.group_id = p_group_id
      AND gm.user_id = auth.uid()
      AND gm.status = 'active'
  );
$$;

-- Helper: check if current user is creator/admin of a group
CREATE OR REPLACE FUNCTION public.is_group_admin(p_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.group_members gm
    WHERE gm.group_id = p_group_id
      AND gm.user_id = auth.uid()
      AND gm.status = 'active'
      AND gm.role IN ('creator', 'admin')
  );
$$;

-- Helper: check if current user shares at least one active group with target user
CREATE OR REPLACE FUNCTION public.shares_group_with(p_other_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_other_user_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.group_members gm1
      JOIN public.group_members gm2 ON gm1.group_id = gm2.group_id
      WHERE gm1.user_id = auth.uid()
        AND gm2.user_id = p_other_user_id
        AND gm1.status = 'active'
        AND gm2.status = 'active'
    );
$$;

-- Prevent non-admin users from altering their own role or active flag
CREATE OR REPLACE FUNCTION public.guard_profile_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF NEW.role <> OLD.role OR NEW.is_active <> OLD.is_active OR NEW.email <> OLD.email THEN
      RAISE EXCEPTION 'Cannot modify restricted profile attributes directly';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_profile_update
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_update();

-- PROFILES policies
CREATE POLICY profiles_select_self_or_comember ON public.profiles
  FOR SELECT TO authenticated
  USING (public.shares_group_with(id));

CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- GROUPS policies
CREATE POLICY groups_select_member ON public.groups
  FOR SELECT TO authenticated
  USING (public.is_active_group_member(id));

CREATE POLICY groups_update_admin ON public.groups
  FOR UPDATE TO authenticated
  USING (public.is_group_admin(id))
  WITH CHECK (public.is_group_admin(id));

-- GROUP MEMBERS policies (read-only for members; mutations via RPC)
CREATE POLICY group_members_select_member ON public.group_members
  FOR SELECT TO authenticated
  USING (public.is_active_group_member(group_id));

-- INVITATIONS policies (visible to creator or group admins; mutations via Edge Functions/RPCs)
CREATE POLICY invitations_select_authorized ON public.invitations
  FOR SELECT TO authenticated
  USING (
    invited_by = auth.uid()
    OR (group_id IS NOT NULL AND public.is_group_admin(group_id))
  );

-- EXPENSES policies (read-only for active group members; mutations via RPC)
CREATE POLICY expenses_select_member ON public.expenses
  FOR SELECT TO authenticated
  USING (public.is_active_group_member(group_id));

-- EXPENSE SPLITS policies
CREATE POLICY expense_splits_select_member ON public.expense_splits
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.expenses e
      WHERE e.id = expense_id
        AND public.is_active_group_member(e.group_id)
    )
  );

-- EXPENSE COMMENTS policies
CREATE POLICY expense_comments_select_member ON public.expense_comments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.expenses e
      WHERE e.id = expense_id
        AND public.is_active_group_member(e.group_id)
    )
  );

CREATE POLICY expense_comments_insert_member ON public.expense_comments
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.expenses e
      WHERE e.id = expense_id
        AND e.deleted_at IS NULL
        AND public.is_active_group_member(e.group_id)
    )
  );

CREATE POLICY expense_comments_update_author ON public.expense_comments
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- SETTLEMENTS policies (read-only for active members; mutations via RPC)
CREATE POLICY settlements_select_member ON public.settlements
  FOR SELECT TO authenticated
  USING (public.is_active_group_member(group_id));

-- ACTIVITY LOGS policies
CREATE POLICY activity_logs_select_member ON public.activity_logs
  FOR SELECT TO authenticated
  USING (
    actor_id = auth.uid()
    OR (group_id IS NOT NULL AND public.is_active_group_member(group_id))
  );

-- NOTIFICATIONS policies
CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Grant schema, table, and function privileges explicitly for Supabase roles
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO service_role;

GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, UPDATE ON public.groups TO authenticated;
GRANT SELECT ON public.group_members, public.invitations, public.expenses, public.expense_splits, public.settlements, public.activity_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.expense_comments TO authenticated;
GRANT SELECT, UPDATE ON public.notifications TO authenticated;

-- Revoke direct write access to financial & membership tables from authenticated/anon users
-- so all invariants, audit logs, and notifications are enforced atomically in RPCs.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.groups FROM authenticated;
GRANT UPDATE ON public.groups TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.group_members FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.invitations FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.expenses FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.expense_splits FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.settlements FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.activity_logs FROM authenticated;
REVOKE INSERT, DELETE ON public.notifications FROM authenticated;
-- 0003_financial_rpcs.sql
-- Transactional database functions ensuring exact paise invariants,
-- idempotency, optimistic concurrency, audit logs, and notifications.

-- Internal helper: notify all active group members except the actor
CREATE OR REPLACE FUNCTION public._notify_group_members(
  p_group_id UUID,
  p_actor_id UUID,
  p_activity_id UUID,
  p_type TEXT,
  p_title TEXT,
  p_body TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.notifications (user_id, group_id, actor_id, activity_id, type, title, body)
  SELECT gm.user_id, p_group_id, p_actor_id, p_activity_id, p_type, p_title, p_body
  FROM public.group_members gm
  WHERE gm.group_id = p_group_id
    AND gm.status = 'active'
    AND gm.user_id <> p_actor_id;
END;
$$;

-- Server-side group balance calculation (exact BIGINT paise)
CREATE OR REPLACE FUNCTION public.get_group_balances(p_group_id UUID)
RETURNS TABLE (
  user_id UUID,
  paid_paise BIGINT,
  share_paise BIGINT,
  settlements_sent_paise BIGINT,
  settlements_received_paise BIGINT,
  net_balance_paise BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_active_group_member(p_group_id) THEN
    RAISE EXCEPTION 'Unauthorized: not an active member of this group';
  END IF;

  RETURN QUERY
  WITH members AS (
    SELECT gm.user_id
    FROM public.group_members gm
    WHERE gm.group_id = p_group_id AND gm.status = 'active'
  ),
  paid AS (
    SELECT e.paid_by AS uid, COALESCE(SUM(e.amount_paise), 0)::BIGINT AS total
    FROM public.expenses e
    WHERE e.group_id = p_group_id AND e.deleted_at IS NULL
    GROUP BY e.paid_by
  ),
  shares AS (
    SELECT es.user_id AS uid, COALESCE(SUM(es.share_paise), 0)::BIGINT AS total
    FROM public.expense_splits es
    JOIN public.expenses e ON e.id = es.expense_id
    WHERE e.group_id = p_group_id AND e.deleted_at IS NULL
    GROUP BY es.user_id
  ),
  sent AS (
    SELECT s.from_user_id AS uid, COALESCE(SUM(s.amount_paise), 0)::BIGINT AS total
    FROM public.settlements s
    WHERE s.group_id = p_group_id AND s.status = 'completed'
    GROUP BY s.from_user_id
  ),
  received AS (
    SELECT s.to_user_id AS uid, COALESCE(SUM(s.amount_paise), 0)::BIGINT AS total
    FROM public.settlements s
    WHERE s.group_id = p_group_id AND s.status = 'completed'
    GROUP BY s.to_user_id
  )
  SELECT
    m.user_id,
    COALESCE(p.total, 0)::BIGINT AS paid_paise,
    COALESCE(sh.total, 0)::BIGINT AS share_paise,
    COALESCE(sn.total, 0)::BIGINT AS settlements_sent_paise,
    COALESCE(rc.total, 0)::BIGINT AS settlements_received_paise,
    (
      COALESCE(p.total, 0)
      - COALESCE(sh.total, 0)
      + COALESCE(sn.total, 0)
      - COALESCE(rc.total, 0)
    )::BIGINT AS net_balance_paise
  FROM members m
  LEFT JOIN paid p ON p.uid = m.user_id
  LEFT JOIN shares sh ON sh.uid = m.user_id
  LEFT JOIN sent sn ON sn.uid = m.user_id
  LEFT JOIN received rc ON rc.uid = m.user_id;
END;
$$;

-- Create group + add creator as active creator member
CREATE OR REPLACE FUNCTION public.create_group_tx(
  p_name TEXT,
  p_description TEXT DEFAULT '',
  p_category TEXT DEFAULT 'Friends',
  p_icon TEXT DEFAULT 'users'
)
RETURNS public.groups
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_group public.groups;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  INSERT INTO public.groups (name, description, category, icon, created_by)
  VALUES (trim(p_name), COALESCE(trim(p_description), ''), p_category, COALESCE(p_icon, 'users'), v_uid)
  RETURNING * INTO v_group;

  INSERT INTO public.group_members (group_id, user_id, role, status, invited_by)
  VALUES (v_group.id, v_uid, 'creator', 'active', v_uid);

  INSERT INTO public.activity_logs (group_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_group.id,
    v_uid,
    'group_created',
    'group',
    v_group.id,
    jsonb_build_object('name', v_group.name, 'category', v_group.category)
  );

  RETURN v_group;
END;
$$;

-- Archive or unarchive a group
CREATE OR REPLACE FUNCTION public.archive_group_tx(
  p_group_id UUID,
  p_archived BOOLEAN
)
RETURNS public.groups
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_group public.groups;
  v_act_id UUID;
  v_actor_name TEXT;
BEGIN
  IF NOT public.is_group_admin(p_group_id) THEN
    RAISE EXCEPTION 'Only group creators or admins can archive or restore a group';
  END IF;

  UPDATE public.groups
  SET is_archived = p_archived,
      archived_at = CASE WHEN p_archived THEN now() ELSE NULL END
  WHERE id = p_group_id
  RETURNING * INTO v_group;

  SELECT full_name INTO v_actor_name FROM public.profiles WHERE id = v_uid;

  INSERT INTO public.activity_logs (group_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_group_id,
    v_uid,
    'group_archived',
    'group',
    p_group_id,
    jsonb_build_object('archived', p_archived, 'name', v_group.name)
  )
  RETURNING id INTO v_act_id;

  PERFORM public._notify_group_members(
    p_group_id,
    v_uid,
    v_act_id,
    'group_archived',
    v_group.name,
    format('%s %s "%s"', COALESCE(v_actor_name, 'A member'), CASE WHEN p_archived THEN 'archived' ELSE 'restored' END, v_group.name)
  );

  RETURN v_group;
END;
$$;

-- Remove member or leave group (only when member net balance is zero)
CREATE OR REPLACE FUNCTION public.remove_group_member_tx(
  p_group_id UUID,
  p_target_user_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_target_role TEXT;
  v_net_balance BIGINT := 0;
  v_group_name TEXT;
  v_target_name TEXT;
  v_actor_name TEXT;
  v_action TEXT;
  v_act_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_target_user_id <> v_uid AND NOT public.is_group_admin(p_group_id) THEN
    RAISE EXCEPTION 'Only group admins can remove other members';
  END IF;

  SELECT gm.role INTO v_target_role
  FROM public.group_members gm
  WHERE gm.group_id = p_group_id AND gm.user_id = p_target_user_id AND gm.status = 'active'
  FOR UPDATE;

  IF v_target_role IS NULL THEN
    RAISE EXCEPTION 'User is not an active member of this group';
  END IF;

  IF v_target_role = 'creator' THEN
    RAISE EXCEPTION 'Group creator cannot be removed from the group';
  END IF;

  SELECT COALESCE(gb.net_balance_paise, 0) INTO v_net_balance
  FROM public.get_group_balances(p_group_id) gb
  WHERE gb.user_id = p_target_user_id;

  IF v_net_balance <> 0 THEN
    RAISE EXCEPTION 'Cannot remove member with unsettled balance (% paise)', v_net_balance;
  END IF;

  v_action := CASE WHEN p_target_user_id = v_uid THEN 'member_left' ELSE 'member_removed' END;

  UPDATE public.group_members
  SET status = CASE WHEN p_target_user_id = v_uid THEN 'left' ELSE 'removed' END,
      left_at = now()
  WHERE group_id = p_group_id AND user_id = p_target_user_id;

  SELECT name INTO v_group_name FROM public.groups WHERE id = p_group_id;
  SELECT full_name INTO v_target_name FROM public.profiles WHERE id = p_target_user_id;
  SELECT full_name INTO v_actor_name FROM public.profiles WHERE id = v_uid;

  INSERT INTO public.activity_logs (group_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_group_id,
    v_uid,
    v_action,
    'group_member',
    p_target_user_id,
    jsonb_build_object('target_user_id', p_target_user_id, 'target_name', v_target_name)
  )
  RETURNING id INTO v_act_id;

  PERFORM public._notify_group_members(
    p_group_id,
    v_uid,
    v_act_id,
    v_action,
    v_group_name,
    CASE
      WHEN v_action = 'member_left' THEN format('%s left %s', COALESCE(v_target_name, 'A member'), v_group_name)
      ELSE format('%s removed %s from %s', COALESCE(v_actor_name, 'Admin'), COALESCE(v_target_name, 'a member'), v_group_name)
    END
  );
END;
$$;

-- Create expense atomically with idempotency and exact paise split validation
CREATE OR REPLACE FUNCTION public.create_expense_tx(
  p_group_id UUID,
  p_client_request_id UUID,
  p_title TEXT,
  p_description TEXT,
  p_amount_paise BIGINT,
  p_category TEXT,
  p_split_type TEXT,
  p_paid_by UUID,
  p_expense_date TIMESTAMPTZ,
  p_receipt_path TEXT,
  p_splits JSONB
)
RETURNS public.expenses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_existing public.expenses;
  v_expense public.expenses;
  v_is_archived BOOLEAN;
  v_split_sum BIGINT := 0;
  v_split_count INTEGER := 0;
  v_item JSONB;
  v_member_ok BOOLEAN;
  v_act_id UUID;
  v_actor_name TEXT;
  v_group_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_active_group_member(p_group_id) THEN
    RAISE EXCEPTION 'Unauthorized: you are not an active member of this group';
  END IF;

  -- Idempotent replay protection for offline sync / duplicate clicks
  IF p_client_request_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.expenses
    WHERE client_request_id = p_client_request_id;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  SELECT is_archived, name INTO v_is_archived, v_group_name
  FROM public.groups WHERE id = p_group_id;

  IF v_is_archived THEN
    RAISE EXCEPTION 'Cannot add expenses to an archived group';
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Expense amount must be positive';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = p_group_id AND user_id = p_paid_by AND status = 'active'
  ) INTO v_member_ok;

  IF NOT v_member_ok THEN
    RAISE EXCEPTION 'Payer must be an active member of the group';
  END IF;

  IF p_splits IS NULL OR jsonb_typeof(p_splits) <> 'array' OR jsonb_array_length(p_splits) = 0 THEN
    RAISE EXCEPTION 'At least one participant split is required';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_splits)
  LOOP
    IF (v_item->>'share_paise')::BIGINT < 0 THEN
      RAISE EXCEPTION 'Participant share cannot be negative';
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM public.group_members
      WHERE group_id = p_group_id
        AND user_id = (v_item->>'user_id')::UUID
        AND status = 'active'
    ) INTO v_member_ok;

    IF NOT v_member_ok THEN
      RAISE EXCEPTION 'All split participants must be active members of the group';
    END IF;

    v_split_sum := v_split_sum + (v_item->>'share_paise')::BIGINT;
    v_split_count := v_split_count + 1;
  END LOOP;

  IF v_split_sum <> p_amount_paise THEN
    RAISE EXCEPTION 'Split shares sum (%) does not equal total expense (%)', v_split_sum, p_amount_paise;
  END IF;

  INSERT INTO public.expenses (
    group_id, client_request_id, title, description, amount_paise, category,
    split_type, paid_by, expense_date, receipt_path, created_by, updated_by
  ) VALUES (
    p_group_id, p_client_request_id, trim(p_title), COALESCE(trim(p_description), ''),
    p_amount_paise, p_category, p_split_type, p_paid_by, COALESCE(p_expense_date, now()),
    p_receipt_path, v_uid, v_uid
  )
  RETURNING * INTO v_expense;

  INSERT INTO public.expense_splits (expense_id, user_id, share_paise, percentage_bps, share_weight)
  SELECT
    v_expense.id,
    (x->>'user_id')::UUID,
    (x->>'share_paise')::BIGINT,
    NULLIF(x->>'percentage_bps', '')::INTEGER,
    NULLIF(x->>'share_weight', '')::INTEGER
  FROM jsonb_array_elements(p_splits) AS x;

  SELECT full_name INTO v_actor_name FROM public.profiles WHERE id = v_uid;

  INSERT INTO public.activity_logs (group_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_group_id,
    v_uid,
    'expense_created',
    'expense',
    v_expense.id,
    jsonb_build_object(
      'title', v_expense.title,
      'amount_paise', v_expense.amount_paise,
      'category', v_expense.category,
      'paid_by', v_expense.paid_by,
      'split_type', v_expense.split_type,
      'splits', p_splits
    )
  )
  RETURNING id INTO v_act_id;

  PERFORM public._notify_group_members(
    p_group_id,
    v_uid,
    v_act_id,
    'expense_created',
    format('New expense in %s', v_group_name),
    format('%s added "%s" (₹%s)', COALESCE(v_actor_name, 'A member'), v_expense.title, to_char(v_expense.amount_paise / 100.0, 'FM999999990.00'))
  );

  RETURN v_expense;
END;
$$;

-- Update expense atomically with optimistic concurrency & audit log
CREATE OR REPLACE FUNCTION public.update_expense_tx(
  p_expense_id UUID,
  p_expected_version INTEGER,
  p_title TEXT,
  p_description TEXT,
  p_amount_paise BIGINT,
  p_category TEXT,
  p_split_type TEXT,
  p_paid_by UUID,
  p_expense_date TIMESTAMPTZ,
  p_receipt_path TEXT,
  p_splits JSONB
)
RETURNS public.expenses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_old public.expenses;
  v_new public.expenses;
  v_old_splits JSONB;
  v_split_sum BIGINT := 0;
  v_item JSONB;
  v_member_ok BOOLEAN;
  v_act_id UUID;
  v_actor_name TEXT;
  v_group_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_old
  FROM public.expenses
  WHERE id = p_expense_id
  FOR UPDATE;

  IF NOT FOUND OR v_old.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Expense not found or already deleted';
  END IF;

  IF NOT public.is_active_group_member(v_old.group_id) THEN
    RAISE EXCEPTION 'Unauthorized: not an active member of this group';
  END IF;

  IF p_expected_version IS NOT NULL AND v_old.version <> p_expected_version THEN
    RAISE EXCEPTION 'Concurrent update conflict: expense was modified by another user';
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Expense amount must be positive';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = v_old.group_id AND user_id = p_paid_by AND status = 'active'
  ) INTO v_member_ok;

  IF NOT v_member_ok THEN
    RAISE EXCEPTION 'Payer must be an active member of the group';
  END IF;

  IF p_splits IS NULL OR jsonb_typeof(p_splits) <> 'array' OR jsonb_array_length(p_splits) = 0 THEN
    RAISE EXCEPTION 'At least one participant split is required';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_splits)
  LOOP
    IF (v_item->>'share_paise')::BIGINT < 0 THEN
      RAISE EXCEPTION 'Participant share cannot be negative';
    END IF;
    v_split_sum := v_split_sum + (v_item->>'share_paise')::BIGINT;
  END LOOP;

  IF v_split_sum <> p_amount_paise THEN
    RAISE EXCEPTION 'Split shares sum (%) does not equal total expense (%)', v_split_sum, p_amount_paise;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'user_id', user_id,
    'share_paise', share_paise,
    'percentage_bps', percentage_bps,
    'share_weight', share_weight
  )), '[]'::jsonb)
  INTO v_old_splits
  FROM public.expense_splits
  WHERE expense_id = p_expense_id;

  UPDATE public.expenses
  SET title = trim(p_title),
      description = COALESCE(trim(p_description), ''),
      amount_paise = p_amount_paise,
      category = p_category,
      split_type = p_split_type,
      paid_by = p_paid_by,
      expense_date = COALESCE(p_expense_date, v_old.expense_date),
      receipt_path = COALESCE(p_receipt_path, v_old.receipt_path),
      updated_by = v_uid,
      version = v_old.version + 1
  WHERE id = p_expense_id
  RETURNING * INTO v_new;

  DELETE FROM public.expense_splits WHERE expense_id = p_expense_id;

  INSERT INTO public.expense_splits (expense_id, user_id, share_paise, percentage_bps, share_weight)
  SELECT
    p_expense_id,
    (x->>'user_id')::UUID,
    (x->>'share_paise')::BIGINT,
    NULLIF(x->>'percentage_bps', '')::INTEGER,
    NULLIF(x->>'share_weight', '')::INTEGER
  FROM jsonb_array_elements(p_splits) AS x;

  SELECT full_name INTO v_actor_name FROM public.profiles WHERE id = v_uid;
  SELECT name INTO v_group_name FROM public.groups WHERE id = v_old.group_id;

  INSERT INTO public.activity_logs (group_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_old.group_id,
    v_uid,
    'expense_updated',
    'expense',
    p_expense_id,
    jsonb_build_object(
      'before', jsonb_build_object(
        'title', v_old.title,
        'amount_paise', v_old.amount_paise,
        'paid_by', v_old.paid_by,
        'split_type', v_old.split_type,
        'splits', v_old_splits
      ),
      'after', jsonb_build_object(
        'title', v_new.title,
        'amount_paise', v_new.amount_paise,
        'paid_by', v_new.paid_by,
        'split_type', v_new.split_type,
        'splits', p_splits
      )
    )
  )
  RETURNING id INTO v_act_id;

  PERFORM public._notify_group_members(
    v_old.group_id,
    v_uid,
    v_act_id,
    'expense_updated',
    format('Expense updated in %s', v_group_name),
    format('%s updated "%s" (₹%s)', COALESCE(v_actor_name, 'A member'), v_new.title, to_char(v_new.amount_paise / 100.0, 'FM999999990.00'))
  );

  RETURN v_new;
END;
$$;

-- Soft-delete expense (preserves financial audit history)
CREATE OR REPLACE FUNCTION public.delete_expense_tx(p_expense_id UUID)
RETURNS public.expenses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_expense public.expenses;
  v_act_id UUID;
  v_actor_name TEXT;
  v_group_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_expense
  FROM public.expenses
  WHERE id = p_expense_id
  FOR UPDATE;

  IF NOT FOUND OR v_expense.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Expense not found or already deleted';
  END IF;

  IF NOT public.is_active_group_member(v_expense.group_id) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF v_expense.created_by <> v_uid AND v_expense.paid_by <> v_uid AND NOT public.is_group_admin(v_expense.group_id) THEN
    RAISE EXCEPTION 'Only the expense creator, payer, or a group admin can delete this expense';
  END IF;

  UPDATE public.expenses
  SET deleted_at = now(),
      deleted_by = v_uid,
      updated_by = v_uid,
      version = v_expense.version + 1
  WHERE id = p_expense_id
  RETURNING * INTO v_expense;

  SELECT full_name INTO v_actor_name FROM public.profiles WHERE id = v_uid;
  SELECT name INTO v_group_name FROM public.groups WHERE id = v_expense.group_id;

  INSERT INTO public.activity_logs (group_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_expense.group_id,
    v_uid,
    'expense_deleted',
    'expense',
    p_expense_id,
    jsonb_build_object('title', v_expense.title, 'amount_paise', v_expense.amount_paise)
  )
  RETURNING id INTO v_act_id;

  PERFORM public._notify_group_members(
    v_expense.group_id,
    v_uid,
    v_act_id,
    'expense_deleted',
    format('Expense deleted in %s', v_group_name),
    format('%s deleted "%s" (₹%s)', COALESCE(v_actor_name, 'A member'), v_expense.title, to_char(v_expense.amount_paise / 100.0, 'FM999999990.00'))
  );

  RETURN v_expense;
END;
$$;

-- Record settlement atomically (supports partial/full, idempotent on client_request_id)
CREATE OR REPLACE FUNCTION public.record_settlement_tx(
  p_group_id UUID,
  p_client_request_id UUID,
  p_from_user_id UUID,
  p_to_user_id UUID,
  p_amount_paise BIGINT,
  p_payment_method TEXT,
  p_upi_reference TEXT DEFAULT NULL,
  p_note TEXT DEFAULT '',
  p_settled_at TIMESTAMPTZ DEFAULT now()
)
RETURNS public.settlements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_existing public.settlements;
  v_settlement public.settlements;
  v_from_ok BOOLEAN;
  v_to_ok BOOLEAN;
  v_act_id UUID;
  v_from_name TEXT;
  v_to_name TEXT;
  v_group_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_active_group_member(p_group_id) THEN
    RAISE EXCEPTION 'Unauthorized: not an active member of this group';
  END IF;

  IF p_client_request_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.settlements
    WHERE client_request_id = p_client_request_id;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  IF p_from_user_id = p_to_user_id THEN
    RAISE EXCEPTION 'Sender and receiver must be different members';
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Settlement amount must be positive';
  END IF;

  IF v_uid <> p_from_user_id AND v_uid <> p_to_user_id AND NOT public.is_group_admin(p_group_id) THEN
    RAISE EXCEPTION 'Only involved members or a group admin can record this settlement';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.group_members WHERE group_id = p_group_id AND user_id = p_from_user_id AND status = 'active'
  ) INTO v_from_ok;
  SELECT EXISTS (
    SELECT 1 FROM public.group_members WHERE group_id = p_group_id AND user_id = p_to_user_id AND status = 'active'
  ) INTO v_to_ok;

  IF NOT (v_from_ok AND v_to_ok) THEN
    RAISE EXCEPTION 'Both sender and receiver must be active members of the group';
  END IF;

  INSERT INTO public.settlements (
    group_id, client_request_id, from_user_id, to_user_id, amount_paise,
    payment_method, upi_reference, note, settled_at, status, created_by
  ) VALUES (
    p_group_id, p_client_request_id, p_from_user_id, p_to_user_id, p_amount_paise,
    p_payment_method, NULLIF(trim(COALESCE(p_upi_reference, '')), ''), COALESCE(trim(p_note), ''),
    COALESCE(p_settled_at, now()), 'completed', v_uid
  )
  RETURNING * INTO v_settlement;

  SELECT full_name INTO v_from_name FROM public.profiles WHERE id = p_from_user_id;
  SELECT full_name INTO v_to_name FROM public.profiles WHERE id = p_to_user_id;
  SELECT name INTO v_group_name FROM public.groups WHERE id = p_group_id;

  INSERT INTO public.activity_logs (group_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_group_id,
    v_uid,
    'settlement_recorded',
    'settlement',
    v_settlement.id,
    jsonb_build_object(
      'from_user_id', p_from_user_id,
      'to_user_id', p_to_user_id,
      'amount_paise', p_amount_paise,
      'payment_method', p_payment_method,
      'upi_reference', v_settlement.upi_reference
    )
  )
  RETURNING id INTO v_act_id;

  PERFORM public._notify_group_members(
    p_group_id,
    v_uid,
    v_act_id,
    'settlement_recorded',
    format('Settlement recorded in %s', v_group_name),
    format('%s paid %s ₹%s via %s', COALESCE(v_from_name, 'Member'), COALESCE(v_to_name, 'Member'), to_char(p_amount_paise / 100.0, 'FM999999990.00'), p_payment_method)
  );

  RETURN v_settlement;
END;
$$;

-- Cancel settlement (reversal record with audit trail, never destroys record)
CREATE OR REPLACE FUNCTION public.cancel_settlement_tx(
  p_settlement_id UUID,
  p_reason TEXT DEFAULT 'Cancelled by user'
)
RETURNS public.settlements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_settlement public.settlements;
  v_act_id UUID;
  v_actor_name TEXT;
  v_group_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_settlement
  FROM public.settlements
  WHERE id = p_settlement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Settlement not found';
  END IF;

  IF v_settlement.status = 'cancelled' THEN
    RAISE EXCEPTION 'Settlement is already cancelled';
  END IF;

  IF v_uid <> v_settlement.created_by
     AND v_uid <> v_settlement.from_user_id
     AND v_uid <> v_settlement.to_user_id
     AND NOT public.is_group_admin(v_settlement.group_id) THEN
    RAISE EXCEPTION 'Unauthorized to cancel this settlement';
  END IF;

  UPDATE public.settlements
  SET status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = v_uid,
      cancellation_reason = COALESCE(NULLIF(trim(p_reason), ''), 'Cancelled by user')
  WHERE id = p_settlement_id
  RETURNING * INTO v_settlement;

  SELECT full_name INTO v_actor_name FROM public.profiles WHERE id = v_uid;
  SELECT name INTO v_group_name FROM public.groups WHERE id = v_settlement.group_id;

  INSERT INTO public.activity_logs (group_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_settlement.group_id,
    v_uid,
    'settlement_cancelled',
    'settlement',
    v_settlement.id,
    jsonb_build_object(
      'amount_paise', v_settlement.amount_paise,
      'reason', v_settlement.cancellation_reason
    )
  )
  RETURNING id INTO v_act_id;

  PERFORM public._notify_group_members(
    v_settlement.group_id,
    v_uid,
    v_act_id,
    'settlement_cancelled',
    format('Settlement cancelled in %s', v_group_name),
    format('%s cancelled a settlement of ₹%s', COALESCE(v_actor_name, 'Member'), to_char(v_settlement.amount_paise / 100.0, 'FM999999990.00'))
  );

  RETURN v_settlement;
END;
$$;

-- Revoke a pending invitation
CREATE OR REPLACE FUNCTION public.revoke_invitation_tx(p_invitation_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_inv public.invitations;
BEGIN
  SELECT * INTO v_inv FROM public.invitations WHERE id = p_invitation_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found';
  END IF;

  IF v_inv.invited_by <> v_uid AND (v_inv.group_id IS NULL OR NOT public.is_group_admin(v_inv.group_id)) THEN
    RAISE EXCEPTION 'Unauthorized to revoke this invitation';
  END IF;

  UPDATE public.invitations
  SET status = 'revoked'
  WHERE id = p_invitation_id AND status = 'pending';
END;
$$;
-- 0004_realtime_and_storage.sql
-- Enable Supabase Realtime publications & secure private Storage bucket for receipts.

-- Realtime publication for live cross-device updates
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.groups;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.group_members;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.expenses;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.expense_splits;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.expense_comments;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.settlements;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.activity_logs;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Private Storage bucket for receipts: object path format `<group_id>/<expense_uuid>_<filename>`
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'receipts',
  'receipts',
  FALSE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO NOTHING;

-- Active group members can view receipts for their groups
CREATE POLICY receipts_select_group_member ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'receipts'
    AND public.is_active_group_member((string_to_array(name, '/'))[1]::UUID)
  );

-- Active group members can upload receipts into their group folder
CREATE POLICY receipts_insert_group_member ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'receipts'
    AND public.is_active_group_member((string_to_array(name, '/'))[1]::UUID)
  );

-- Uploader or group admin can remove a receipt
CREATE POLICY receipts_delete_group_member ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'receipts'
    AND (
      owner = auth.uid()
      OR public.is_group_admin((string_to_array(name, '/'))[1]::UUID)
    )
  );
-- 0005_grants_fix.sql
-- Safe idempotent privileges for Supabase service_role and authenticated roles.

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO service_role;

GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, UPDATE ON public.groups TO authenticated;
GRANT SELECT ON public.group_members, public.invitations, public.expenses, public.expense_splits, public.settlements, public.activity_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.expense_comments TO authenticated;
GRANT SELECT, UPDATE ON public.notifications TO authenticated;

GRANT EXECUTE ON FUNCTION
  public.is_active_group_member(UUID),
  public.is_group_admin(UUID),
  public.shares_group_with(UUID),
  public.get_group_balances(UUID),
  public.create_group_tx(TEXT, TEXT, TEXT, TEXT),
  public.archive_group_tx(UUID, BOOLEAN),
  public.remove_group_member_tx(UUID, UUID),
  public.create_expense_tx(UUID, UUID, TEXT, TEXT, BIGINT, TEXT, TEXT, UUID, TIMESTAMPTZ, TEXT, JSONB),
  public.update_expense_tx(UUID, INTEGER, TEXT, TEXT, BIGINT, TEXT, TEXT, UUID, TIMESTAMPTZ, TEXT, JSONB),
  public.delete_expense_tx(UUID),
  public.record_settlement_tx(UUID, UUID, UUID, UUID, BIGINT, TEXT, TEXT, TEXT, TIMESTAMPTZ),
  public.cancel_settlement_tx(UUID, TEXT),
  public.revoke_invitation_tx(UUID)
TO authenticated;
