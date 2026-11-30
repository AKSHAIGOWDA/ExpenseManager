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
