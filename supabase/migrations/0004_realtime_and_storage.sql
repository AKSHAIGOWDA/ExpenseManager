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
