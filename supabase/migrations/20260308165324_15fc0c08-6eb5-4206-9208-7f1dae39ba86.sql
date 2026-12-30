
-- =============================================
-- Fix all RESTRICTIVE policies → PERMISSIVE
-- Fix public role targets → authenticated
-- =============================================

-- === prn ===
DROP POLICY IF EXISTS "Admins and managers can manage prn" ON public.prn;
CREATE POLICY "Admins and managers can manage prn"
  ON public.prn FOR ALL
  TO authenticated
  USING (is_admin_or_manager(auth.uid()))
  WITH CHECK (is_admin_or_manager(auth.uid()));

-- === purchase_orders ===
DROP POLICY IF EXISTS "Admins and managers can manage purchase orders" ON public.purchase_orders;
CREATE POLICY "Admins and managers can manage purchase orders"
  ON public.purchase_orders FOR ALL
  TO authenticated
  USING (is_admin_or_manager(auth.uid()))
  WITH CHECK (is_admin_or_manager(auth.uid()));

-- === vendors ===
DROP POLICY IF EXISTS "Admins and managers can insert vendors" ON public.vendors;
DROP POLICY IF EXISTS "Admins and managers can update vendors" ON public.vendors;
DROP POLICY IF EXISTS "Admins and managers can view vendors" ON public.vendors;
DROP POLICY IF EXISTS "Admins can delete vendors" ON public.vendors;

CREATE POLICY "Admins and managers can view vendors"
  ON public.vendors FOR SELECT TO authenticated
  USING (is_admin_or_manager(auth.uid()));
CREATE POLICY "Admins and managers can insert vendors"
  ON public.vendors FOR INSERT TO authenticated
  WITH CHECK (is_admin_or_manager(auth.uid()));
CREATE POLICY "Admins and managers can update vendors"
  ON public.vendors FOR UPDATE TO authenticated
  USING (is_admin_or_manager(auth.uid()))
  WITH CHECK (is_admin_or_manager(auth.uid()));
CREATE POLICY "Admins can delete vendors"
  ON public.vendors FOR DELETE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

-- === invoices ===
DROP POLICY IF EXISTS "Admins and managers can manage invoices" ON public.invoices;
CREATE POLICY "Admins and managers can manage invoices"
  ON public.invoices FOR ALL TO authenticated
  USING (is_admin_or_manager(auth.uid()))
  WITH CHECK (is_admin_or_manager(auth.uid()));

-- === vendor_payments ===
DROP POLICY IF EXISTS "Admins and managers can manage vendor payments" ON public.vendor_payments;
CREATE POLICY "Admins and managers can manage vendor payments"
  ON public.vendor_payments FOR ALL TO authenticated
  USING (is_admin_or_manager(auth.uid()))
  WITH CHECK (is_admin_or_manager(auth.uid()));

-- === deleted_items ===
DROP POLICY IF EXISTS "Admins and managers can view deleted items" ON public.deleted_items;
DROP POLICY IF EXISTS "Admins and managers can permanently delete" ON public.deleted_items;
DROP POLICY IF EXISTS "Users can insert their own deleted items" ON public.deleted_items;

CREATE POLICY "Admins and managers can view deleted items"
  ON public.deleted_items FOR SELECT TO authenticated
  USING (is_admin_or_manager(auth.uid()));
CREATE POLICY "Admins and managers can permanently delete"
  ON public.deleted_items FOR DELETE TO authenticated
  USING (is_admin_or_manager(auth.uid()));
CREATE POLICY "Users can insert their own deleted items"
  ON public.deleted_items FOR INSERT TO authenticated
  WITH CHECK (deleted_by = auth.uid());

-- === quotations ===
DROP POLICY IF EXISTS "Admins and managers can manage quotations" ON public.quotations;
CREATE POLICY "Admins and managers can manage quotations"
  ON public.quotations FOR ALL TO authenticated
  USING (is_admin_or_manager(auth.uid()))
  WITH CHECK (is_admin_or_manager(auth.uid()));

-- === audit_logs ===
DROP POLICY IF EXISTS "Admins can view audit logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Authenticated users can insert own audit logs" ON public.audit_logs;

CREATE POLICY "Admins can view audit logs"
  ON public.audit_logs FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Authenticated users can insert own audit logs"
  ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- === assets ===
DROP POLICY IF EXISTS "Admins and managers can view assets" ON public.assets;
DROP POLICY IF EXISTS "Admins and managers can insert assets" ON public.assets;
DROP POLICY IF EXISTS "Admins and managers can update assets" ON public.assets;
DROP POLICY IF EXISTS "Admins can delete assets" ON public.assets;

CREATE POLICY "Admins and managers can view assets"
  ON public.assets FOR SELECT TO authenticated
  USING (is_admin_or_manager(auth.uid()));
CREATE POLICY "Admins and managers can insert assets"
  ON public.assets FOR INSERT TO authenticated
  WITH CHECK (is_admin_or_manager(auth.uid()));
CREATE POLICY "Admins and managers can update assets"
  ON public.assets FOR UPDATE TO authenticated
  USING (is_admin_or_manager(auth.uid()))
  WITH CHECK (is_admin_or_manager(auth.uid()));
CREATE POLICY "Admins can delete assets"
  ON public.assets FOR DELETE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

-- === po_line_items ===
DROP POLICY IF EXISTS "Admins and managers can manage po_line_items" ON public.po_line_items;
CREATE POLICY "Admins and managers can manage po_line_items"
  ON public.po_line_items FOR ALL TO authenticated
  USING (is_admin_or_manager(auth.uid()))
  WITH CHECK (is_admin_or_manager(auth.uid()));

-- === grn ===
DROP POLICY IF EXISTS "Admins and managers can manage grn" ON public.grn;
CREATE POLICY "Admins and managers can manage grn"
  ON public.grn FOR ALL TO authenticated
  USING (is_admin_or_manager(auth.uid()))
  WITH CHECK (is_admin_or_manager(auth.uid()));

-- === user_roles ===
DROP POLICY IF EXISTS "Users can view own roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can insert user roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can update user roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can delete user roles" ON public.user_roles;

CREATE POLICY "Users can view own roles"
  ON public.user_roles FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "Admins can insert user roles"
  ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can update user roles"
  ON public.user_roles FOR UPDATE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can delete user roles"
  ON public.user_roles FOR DELETE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

-- === employee_assets ===
DROP POLICY IF EXISTS "Admins and managers can manage employee assets" ON public.employee_assets;
CREATE POLICY "Admins and managers can manage employee assets"
  ON public.employee_assets FOR ALL TO authenticated
  USING (is_admin_or_manager(auth.uid()))
  WITH CHECK (is_admin_or_manager(auth.uid()));

-- === asset_write_off ===
DROP POLICY IF EXISTS "Admins and managers can manage write-offs" ON public.asset_write_off;
CREATE POLICY "Admins and managers can manage write-offs"
  ON public.asset_write_off FOR ALL TO authenticated
  USING (is_admin_or_manager(auth.uid()))
  WITH CHECK (is_admin_or_manager(auth.uid()));

-- === profiles ===
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Profiles created by system only" ON public.profiles;

CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT TO authenticated
  USING (auth.uid() = id);
CREATE POLICY "Admins can view all profiles"
  ON public.profiles FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);
CREATE POLICY "Profiles created by system only"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (false);

-- === asset_types ===
DROP POLICY IF EXISTS "Admins and managers can view asset types" ON public.asset_types;
DROP POLICY IF EXISTS "Admins and managers can insert asset types" ON public.asset_types;
DROP POLICY IF EXISTS "Admins and managers can update asset types" ON public.asset_types;
DROP POLICY IF EXISTS "Admins can delete asset types" ON public.asset_types;

CREATE POLICY "Admins and managers can view asset types"
  ON public.asset_types FOR SELECT TO authenticated
  USING (is_admin_or_manager(auth.uid()));
CREATE POLICY "Admins and managers can insert asset types"
  ON public.asset_types FOR INSERT TO authenticated
  WITH CHECK (is_admin_or_manager(auth.uid()));
CREATE POLICY "Admins and managers can update asset types"
  ON public.asset_types FOR UPDATE TO authenticated
  USING (is_admin_or_manager(auth.uid()))
  WITH CHECK (is_admin_or_manager(auth.uid()));
CREATE POLICY "Admins can delete asset types"
  ON public.asset_types FOR DELETE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));
