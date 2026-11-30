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
