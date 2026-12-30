-- 1. Make ticket-attachments bucket private
UPDATE storage.buckets SET public = false WHERE id = 'ticket-attachments';

-- 2. Drop the overly permissive SELECT policy
DROP POLICY IF EXISTS "Anyone can view ticket attachments" ON storage.objects;

-- 3. Create scoped SELECT policy for authenticated users
CREATE POLICY "Authenticated users can view ticket attachments"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'ticket-attachments'
  AND (
    auth.uid()::text = (storage.foldername(name))[1]
    OR is_admin_or_manager(auth.uid())
  )
);

-- 4. Add UPDATE policy scoped to file owner
CREATE POLICY "Users can update own ticket attachments"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'ticket-attachments'
  AND auth.uid()::text = (storage.foldername(name))[1]
)
WITH CHECK (
  bucket_id = 'ticket-attachments'
  AND auth.uid()::text = (storage.foldername(name))[1]
);

-- 5. Remove client-side audit log INSERT policy
DROP POLICY IF EXISTS "Authenticated users can insert own audit logs" ON audit_logs;

-- 6. Create a SECURITY DEFINER function for audit logging
CREATE OR REPLACE FUNCTION public.log_audit_entry(
  _action text,
  _table_name text,
  _record_id text,
  _old_data jsonb DEFAULT NULL,
  _new_data jsonb DEFAULT NULL,
  _user_agent text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO audit_logs (action, table_name, record_id, old_data, new_data, user_id, user_agent)
  VALUES (_action, _table_name, _record_id::uuid, _old_data, _new_data, auth.uid(), _user_agent);
END;
$$;