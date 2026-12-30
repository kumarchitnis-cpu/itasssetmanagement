
-- 1. Tighten ticket-attachments INSERT policy to enforce per-user folder
DROP POLICY IF EXISTS "Authenticated users can upload ticket attachments" ON storage.objects;
CREATE POLICY "Authenticated users can upload ticket attachments"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'ticket-attachments'
  AND (auth.uid())::text = (storage.foldername(name))[1]
);

-- 2. Revoke EXECUTE from anon/authenticated on SECURITY DEFINER functions
-- that should only run from triggers or trusted server contexts.
REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.log_audit_entry(text, text, text, jsonb, jsonb, text) FROM PUBLIC, anon, authenticated;

-- Note: public.has_role and public.is_admin_or_manager must remain executable
-- by authenticated because they are referenced inside RLS policies and evaluated
-- as the calling role. They are SECURITY DEFINER with a fixed search_path and
-- only read the user_roles table — safe to expose.
