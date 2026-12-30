
DROP POLICY IF EXISTS "System inserts reminders" ON public.approval_reminders_log;
CREATE POLICY "Admins/managers insert reminders" ON public.approval_reminders_log
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'));
