
-- Fix 1: Restrict deleted_items SELECT to admins/managers only
DROP POLICY IF EXISTS "Authenticated users can view deleted items" ON public.deleted_items;
CREATE POLICY "Admins and managers can view deleted items"
  ON public.deleted_items FOR SELECT
  TO authenticated
  USING (public.is_admin_or_manager(auth.uid()));

-- Fix 2: Restrict audit_logs INSERT to authenticated users with user_id check
DROP POLICY IF EXISTS "System can insert audit logs" ON public.audit_logs;
CREATE POLICY "Authenticated users can insert own audit logs"
  ON public.audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());
