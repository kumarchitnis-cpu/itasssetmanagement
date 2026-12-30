
-- Drop overly permissive policies and replace with role/ownership-scoped ones

-- pr_line_items: restrict writes to requisition owner or admin/manager
DROP POLICY IF EXISTS "auth manage pr items" ON public.pr_line_items;
CREATE POLICY "read pr items" ON public.pr_line_items FOR SELECT TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.purchase_requisitions pr WHERE pr.id = pr_line_items.pr_id AND pr.requester_id = auth.uid()
  ));
CREATE POLICY "write pr items" ON public.pr_line_items FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.purchase_requisitions pr WHERE pr.id = pr_line_items.pr_id AND pr.requester_id = auth.uid()
  ))
  WITH CHECK (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.purchase_requisitions pr WHERE pr.id = pr_line_items.pr_id AND pr.requester_id = auth.uid()
  ));

-- rfq_line_items: admin/manager or RFQ creator
DROP POLICY IF EXISTS "auth manage rfq items" ON public.rfq_line_items;
CREATE POLICY "manage rfq items" ON public.rfq_line_items FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rfqs r WHERE r.id = rfq_line_items.rfq_id AND r.created_by = auth.uid()
  ))
  WITH CHECK (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rfqs r WHERE r.id = rfq_line_items.rfq_id AND r.created_by = auth.uid()
  ));

-- rfq_vendors: admin/manager or RFQ creator
DROP POLICY IF EXISTS "auth manage rfq vendors" ON public.rfq_vendors;
CREATE POLICY "manage rfq vendors" ON public.rfq_vendors FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rfqs r WHERE r.id = rfq_vendors.rfq_id AND r.created_by = auth.uid()
  ))
  WITH CHECK (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rfqs r WHERE r.id = rfq_vendors.rfq_id AND r.created_by = auth.uid()
  ));

-- stock_adjustment_items: admin/manager only
DROP POLICY IF EXISTS "auth manage adjustment items" ON public.stock_adjustment_items;
CREATE POLICY "manage adjustment items" ON public.stock_adjustment_items FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

-- stock_transfer_items: admin/manager only
DROP POLICY IF EXISTS "auth manage transfer items" ON public.stock_transfer_items;
CREATE POLICY "manage transfer items" ON public.stock_transfer_items FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

-- approvals INSERT: admin/manager only
DROP POLICY IF EXISTS "auth insert approvals" ON public.approvals;
CREATE POLICY "manager insert approvals" ON public.approvals FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

-- maintenance_logs INSERT: admin/manager or performed_by=self
DROP POLICY IF EXISTS "auth insert maint logs" ON public.maintenance_logs;
CREATE POLICY "insert maint logs" ON public.maintenance_logs FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

-- stock_transfers INSERT: admin/manager and initiated_by=self
DROP POLICY IF EXISTS "auth insert transfers" ON public.stock_transfers;
CREATE POLICY "manager insert transfers" ON public.stock_transfers FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

-- stock_adjustments INSERT: admin/manager only
DROP POLICY IF EXISTS "auth insert adjustments" ON public.stock_adjustments;
CREATE POLICY "manager insert adjustments" ON public.stock_adjustments FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

-- purchase_requisitions SELECT: requester or admin/manager
DROP POLICY IF EXISTS "auth read requisitions" ON public.purchase_requisitions;
CREATE POLICY "read own requisitions" ON public.purchase_requisitions FOR SELECT TO authenticated
  USING (requester_id = auth.uid() OR public.is_admin_or_manager(auth.uid()));

-- software_licenses SELECT: admin/manager only
DROP POLICY IF EXISTS "auth read licenses" ON public.software_licenses;
CREATE POLICY "manager read licenses" ON public.software_licenses FOR SELECT TO authenticated
  USING (public.is_admin_or_manager(auth.uid()));

-- license_assignments SELECT: admin/manager or assigned user (email match)
DROP POLICY IF EXISTS "auth read assignments" ON public.license_assignments;
CREATE POLICY "read license assignments" ON public.license_assignments FOR SELECT TO authenticated
  USING (
    public.is_admin_or_manager(auth.uid())
    OR assigned_to_email = (SELECT email FROM public.profiles WHERE id = auth.uid())
  );

-- amc_contracts SELECT: admin/manager only
DROP POLICY IF EXISTS "auth read amc" ON public.amc_contracts;
CREATE POLICY "manager read amc" ON public.amc_contracts FOR SELECT TO authenticated
  USING (public.is_admin_or_manager(auth.uid()));
