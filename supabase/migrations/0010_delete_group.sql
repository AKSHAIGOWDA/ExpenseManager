-- Allow only the group creator to permanently delete a group
DROP POLICY IF EXISTS groups_delete_creator ON public.groups;
CREATE POLICY groups_delete_creator ON public.groups
  FOR DELETE TO authenticated
  USING (created_by = auth.uid());

GRANT DELETE ON public.groups TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_group_tx(p_group_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_creator BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.groups g
    LEFT JOIN public.group_members gm
      ON gm.group_id = g.id AND gm.user_id = v_uid AND gm.status = 'active'
    WHERE g.id = p_group_id
      AND (g.created_by = v_uid OR gm.role = 'creator')
  ) INTO v_is_creator;

  IF NOT v_is_creator THEN
    RAISE EXCEPTION 'Only the group creator can delete this group';
  END IF;

  DELETE FROM public.groups WHERE id = p_group_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_group_tx(UUID) TO authenticated;
