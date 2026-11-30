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
