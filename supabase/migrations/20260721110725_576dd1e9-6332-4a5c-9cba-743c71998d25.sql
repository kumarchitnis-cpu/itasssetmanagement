
-- Tighten public.* SELECT policies (replace USING(true))
DROP POLICY IF EXISTS "auth read settings" ON public.app_settings;
CREATE POLICY "admin read settings" ON public.app_settings FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "auth read approvals" ON public.approvals;
CREATE POLICY "scoped read approvals" ON public.approvals FOR SELECT TO authenticated
  USING (is_admin_or_manager(auth.uid()) OR approver_id = auth.uid());

DROP POLICY IF EXISTS "auth read cycle counts" ON public.cycle_counts;
CREATE POLICY "manager read cycle counts" ON public.cycle_counts FOR SELECT TO authenticated
  USING (is_admin_or_manager(auth.uid()));

DROP POLICY IF EXISTS "auth read maint logs" ON public.maintenance_logs;
CREATE POLICY "manager read maint logs" ON public.maintenance_logs FOR SELECT TO authenticated
  USING (is_admin_or_manager(auth.uid()));

DROP POLICY IF EXISTS "auth read maint sched" ON public.maintenance_schedules;
CREATE POLICY "manager read maint sched" ON public.maintenance_schedules FOR SELECT TO authenticated
  USING (is_admin_or_manager(auth.uid()));

DROP POLICY IF EXISTS "auth read sla" ON public.sla_policies;
CREATE POLICY "manager read sla" ON public.sla_policies FOR SELECT TO authenticated
  USING (is_admin_or_manager(auth.uid()));

DROP POLICY IF EXISTS "auth read adjustments" ON public.stock_adjustments;
CREATE POLICY "manager read adjustments" ON public.stock_adjustments FOR SELECT TO authenticated
  USING (is_admin_or_manager(auth.uid()));

DROP POLICY IF EXISTS "Authenticated can read stock_movements" ON public.stock_movements;
CREATE POLICY "Managers read stock_movements" ON public.stock_movements FOR SELECT TO authenticated
  USING (is_admin_or_manager(auth.uid()));

DROP POLICY IF EXISTS "auth read transfers" ON public.stock_transfers;
CREATE POLICY "scoped read transfers" ON public.stock_transfers FOR SELECT TO authenticated
  USING (is_admin_or_manager(auth.uid()) OR initiated_by = auth.uid());

DROP POLICY IF EXISTS "auth read locations" ON public.warehouse_locations;
CREATE POLICY "manager read locations" ON public.warehouse_locations FOR SELECT TO authenticated
  USING (is_admin_or_manager(auth.uid()));

DROP POLICY IF EXISTS "auth read warehouses" ON public.warehouses;
CREATE POLICY "manager read warehouses" ON public.warehouses FOR SELECT TO authenticated
  USING (is_admin_or_manager(auth.uid()));

-- RFQs: scope both SELECT and INSERT
DROP POLICY IF EXISTS "auth read rfqs" ON public.rfqs;
CREATE POLICY "scoped read rfqs" ON public.rfqs FOR SELECT TO authenticated
  USING (is_admin_or_manager(auth.uid()) OR created_by = auth.uid());

DROP POLICY IF EXISTS "auth insert rfqs" ON public.rfqs;
CREATE POLICY "manager insert rfqs" ON public.rfqs FOR INSERT TO authenticated
  WITH CHECK (is_admin_or_manager(auth.uid()) AND created_by = auth.uid());

-- Notifications INSERT: no more WITH CHECK (true)
DROP POLICY IF EXISTS "auth insert notifications" ON public.notifications;
CREATE POLICY "scoped insert notifications" ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (
    user_id IS NOT NULL
    AND (user_id = auth.uid() OR is_admin_or_manager(auth.uid()))
  );

-- Storage: restrict SELECT on grn-attachments and prn-attachments to admins/managers
DROP POLICY IF EXISTS "Auth read grn-attachments" ON storage.objects;
CREATE POLICY "Managers read grn-attachments" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'grn-attachments' AND is_admin_or_manager(auth.uid()));

DROP POLICY IF EXISTS "Auth read prn-attachments" ON storage.objects;
CREATE POLICY "Managers read prn-attachments" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'prn-attachments' AND is_admin_or_manager(auth.uid()));
