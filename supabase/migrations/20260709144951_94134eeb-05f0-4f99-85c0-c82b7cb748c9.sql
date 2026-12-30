
-- ===========================================================================
-- ENTERPRISE IT MANAGEMENT SUITE — foundational schema
-- ===========================================================================

-- Sequences for human-readable numbers
CREATE SEQUENCE IF NOT EXISTS public.pr_number_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.rfq_number_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.transfer_number_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.adjustment_number_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.count_number_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.amc_number_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.license_number_seq START 1;

CREATE OR REPLACE FUNCTION public.gen_seq_number(prefix TEXT, seq TEXT)
RETURNS TEXT LANGUAGE plpgsql SET search_path = public AS $$
DECLARE n bigint;
BEGIN
  EXECUTE format('SELECT nextval(%L)', seq) INTO n;
  RETURN prefix || '-' || to_char(now(), 'YYYY') || '-' || lpad(n::text, 6, '0');
END; $$;

-- ---------------------------------------------------------------------------
-- 1. PURCHASE REQUISITIONS
-- ---------------------------------------------------------------------------
CREATE TABLE public.purchase_requisitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pr_number TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  requester_id UUID REFERENCES auth.users(id),
  requester_name TEXT,
  department TEXT,
  priority TEXT NOT NULL DEFAULT 'Medium',
  status TEXT NOT NULL DEFAULT 'Draft', -- Draft, Pending Approval, Approved, Rejected, Converted to RFQ, Converted to PO, Cancelled
  justification TEXT,
  required_by DATE,
  estimated_total NUMERIC(14,2) DEFAULT 0,
  approved_by UUID REFERENCES auth.users(id),
  approved_at TIMESTAMPTZ,
  rejection_reason TEXT,
  linked_rfq_id UUID,
  linked_po_id UUID REFERENCES public.purchase_orders(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_requisitions TO authenticated;
GRANT ALL ON public.purchase_requisitions TO service_role;
ALTER TABLE public.purchase_requisitions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read requisitions" ON public.purchase_requisitions FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth insert requisitions" ON public.purchase_requisitions FOR INSERT TO authenticated WITH CHECK (auth.uid() = requester_id);
CREATE POLICY "own or manager update requisitions" ON public.purchase_requisitions FOR UPDATE TO authenticated USING (requester_id = auth.uid() OR public.is_admin_or_manager(auth.uid()));
CREATE POLICY "admin delete requisitions" ON public.purchase_requisitions FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER trg_pr_updated_at BEFORE UPDATE ON public.purchase_requisitions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.pr_line_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pr_id UUID NOT NULL REFERENCES public.purchase_requisitions(id) ON DELETE CASCADE,
  item_description TEXT NOT NULL,
  category TEXT,
  quantity NUMERIC NOT NULL DEFAULT 1,
  estimated_unit_price NUMERIC(14,2) DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pr_line_items TO authenticated;
GRANT ALL ON public.pr_line_items TO service_role;
ALTER TABLE public.pr_line_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage pr items" ON public.pr_line_items FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ---------------------------------------------------------------------------
-- 2. APPROVALS (generic ledger)
-- ---------------------------------------------------------------------------
CREATE TABLE public.approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL, -- 'purchase_requisition', 'purchase_order', 'prn'
  entity_id UUID NOT NULL,
  entity_reference TEXT,
  step_order INT NOT NULL DEFAULT 1,
  approver_id UUID REFERENCES auth.users(id),
  approver_role TEXT,
  status TEXT NOT NULL DEFAULT 'Pending', -- Pending, Approved, Rejected, Skipped
  decision_notes TEXT,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_approvals_entity ON public.approvals(entity_type, entity_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.approvals TO authenticated;
GRANT ALL ON public.approvals TO service_role;
ALTER TABLE public.approvals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read approvals" ON public.approvals FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth insert approvals" ON public.approvals FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "assignee or manager update approvals" ON public.approvals FOR UPDATE TO authenticated USING (approver_id = auth.uid() OR public.is_admin_or_manager(auth.uid()));
CREATE POLICY "admin delete approvals" ON public.approvals FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER trg_approvals_updated_at BEFORE UPDATE ON public.approvals FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ---------------------------------------------------------------------------
-- 3. RFQ + VENDOR COMPARISON
-- ---------------------------------------------------------------------------
CREATE TABLE public.rfqs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rfq_number TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  pr_id UUID REFERENCES public.purchase_requisitions(id) ON DELETE SET NULL,
  description TEXT,
  deadline DATE,
  status TEXT NOT NULL DEFAULT 'Draft', -- Draft, Sent, Responses In, Awarded, Cancelled
  awarded_vendor_id UUID REFERENCES public.vendors(id) ON DELETE SET NULL,
  awarded_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rfqs TO authenticated;
GRANT ALL ON public.rfqs TO service_role;
ALTER TABLE public.rfqs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read rfqs" ON public.rfqs FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth insert rfqs" ON public.rfqs FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "manager update rfqs" ON public.rfqs FOR UPDATE TO authenticated USING (public.is_admin_or_manager(auth.uid()) OR created_by = auth.uid());
CREATE POLICY "admin delete rfqs" ON public.rfqs FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER trg_rfqs_updated_at BEFORE UPDATE ON public.rfqs FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.rfq_vendors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rfq_id UUID NOT NULL REFERENCES public.rfqs(id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES public.vendors(id) ON DELETE CASCADE,
  sent_at TIMESTAMPTZ,
  response_received_at TIMESTAMPTZ,
  total_quote NUMERIC(14,2) DEFAULT 0,
  delivery_days INT,
  payment_terms TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'Invited', -- Invited, Sent, Responded, Declined, Awarded
  UNIQUE(rfq_id, vendor_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rfq_vendors TO authenticated;
GRANT ALL ON public.rfq_vendors TO service_role;
ALTER TABLE public.rfq_vendors ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage rfq vendors" ON public.rfq_vendors FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE TABLE public.rfq_line_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rfq_id UUID NOT NULL REFERENCES public.rfqs(id) ON DELETE CASCADE,
  vendor_id UUID REFERENCES public.vendors(id) ON DELETE CASCADE,
  item_description TEXT NOT NULL,
  quantity NUMERIC NOT NULL DEFAULT 1,
  unit_price NUMERIC(14,2) DEFAULT 0,
  lead_time_days INT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rfq_line_items TO authenticated;
GRANT ALL ON public.rfq_line_items TO service_role;
ALTER TABLE public.rfq_line_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage rfq items" ON public.rfq_line_items FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ---------------------------------------------------------------------------
-- 4. WAREHOUSES & INVENTORY
-- ---------------------------------------------------------------------------
CREATE TABLE public.warehouses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  address TEXT,
  city TEXT,
  country TEXT,
  manager_id UUID REFERENCES auth.users(id),
  manager_name TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.warehouses TO authenticated;
GRANT ALL ON public.warehouses TO service_role;
ALTER TABLE public.warehouses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read warehouses" ON public.warehouses FOR SELECT TO authenticated USING (true);
CREATE POLICY "manager write warehouses" ON public.warehouses FOR INSERT TO authenticated WITH CHECK (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "manager update warehouses" ON public.warehouses FOR UPDATE TO authenticated USING (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "admin delete warehouses" ON public.warehouses FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER trg_warehouses_updated_at BEFORE UPDATE ON public.warehouses FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.warehouse_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id UUID NOT NULL REFERENCES public.warehouses(id) ON DELETE CASCADE,
  zone TEXT,
  rack TEXT,
  shelf TEXT,
  bin TEXT,
  capacity INT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.warehouse_locations TO authenticated;
GRANT ALL ON public.warehouse_locations TO service_role;
ALTER TABLE public.warehouse_locations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read locations" ON public.warehouse_locations FOR SELECT TO authenticated USING (true);
CREATE POLICY "manager write locations" ON public.warehouse_locations FOR ALL TO authenticated USING (public.is_admin_or_manager(auth.uid())) WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE TABLE public.stock_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_number TEXT NOT NULL UNIQUE,
  from_warehouse_id UUID REFERENCES public.warehouses(id) ON DELETE SET NULL,
  to_warehouse_id UUID REFERENCES public.warehouses(id) ON DELETE SET NULL,
  transfer_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'Draft', -- Draft, In Transit, Received, Cancelled
  initiated_by UUID REFERENCES auth.users(id),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stock_transfers TO authenticated;
GRANT ALL ON public.stock_transfers TO service_role;
ALTER TABLE public.stock_transfers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read transfers" ON public.stock_transfers FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth insert transfers" ON public.stock_transfers FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "manager update transfers" ON public.stock_transfers FOR UPDATE TO authenticated USING (public.is_admin_or_manager(auth.uid()) OR initiated_by = auth.uid());
CREATE POLICY "admin delete transfers" ON public.stock_transfers FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER trg_transfers_updated_at BEFORE UPDATE ON public.stock_transfers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.stock_transfer_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_id UUID NOT NULL REFERENCES public.stock_transfers(id) ON DELETE CASCADE,
  asset_id UUID REFERENCES public.assets(id) ON DELETE SET NULL,
  item_description TEXT,
  serial_number TEXT,
  quantity NUMERIC NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stock_transfer_items TO authenticated;
GRANT ALL ON public.stock_transfer_items TO service_role;
ALTER TABLE public.stock_transfer_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage transfer items" ON public.stock_transfer_items FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE TABLE public.stock_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  adjustment_number TEXT NOT NULL UNIQUE,
  warehouse_id UUID REFERENCES public.warehouses(id) ON DELETE SET NULL,
  adjustment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'Draft',
  adjusted_by UUID REFERENCES auth.users(id),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stock_adjustments TO authenticated;
GRANT ALL ON public.stock_adjustments TO service_role;
ALTER TABLE public.stock_adjustments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read adjustments" ON public.stock_adjustments FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth insert adjustments" ON public.stock_adjustments FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "manager update adjustments" ON public.stock_adjustments FOR UPDATE TO authenticated USING (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "admin delete adjustments" ON public.stock_adjustments FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER trg_adjust_updated_at BEFORE UPDATE ON public.stock_adjustments FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.stock_adjustment_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  adjustment_id UUID NOT NULL REFERENCES public.stock_adjustments(id) ON DELETE CASCADE,
  asset_id UUID REFERENCES public.assets(id) ON DELETE SET NULL,
  item_description TEXT,
  serial_number TEXT,
  system_qty NUMERIC DEFAULT 0,
  physical_qty NUMERIC DEFAULT 0,
  variance NUMERIC GENERATED ALWAYS AS (physical_qty - system_qty) STORED,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stock_adjustment_items TO authenticated;
GRANT ALL ON public.stock_adjustment_items TO service_role;
ALTER TABLE public.stock_adjustment_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage adjustment items" ON public.stock_adjustment_items FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE TABLE public.cycle_counts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  count_number TEXT NOT NULL UNIQUE,
  warehouse_id UUID REFERENCES public.warehouses(id) ON DELETE SET NULL,
  count_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'Planned', -- Planned, In Progress, Completed
  counted_by UUID REFERENCES auth.users(id),
  total_items INT DEFAULT 0,
  total_variance NUMERIC DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cycle_counts TO authenticated;
GRANT ALL ON public.cycle_counts TO service_role;
ALTER TABLE public.cycle_counts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read cycle counts" ON public.cycle_counts FOR SELECT TO authenticated USING (true);
CREATE POLICY "manager write cycle counts" ON public.cycle_counts FOR ALL TO authenticated USING (public.is_admin_or_manager(auth.uid())) WITH CHECK (public.is_admin_or_manager(auth.uid()));
CREATE TRIGGER trg_ccount_updated_at BEFORE UPDATE ON public.cycle_counts FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ---------------------------------------------------------------------------
-- 5. SOFTWARE LICENSES
-- ---------------------------------------------------------------------------
CREATE TABLE public.software_licenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_number TEXT NOT NULL UNIQUE,
  product_name TEXT NOT NULL,
  publisher TEXT, -- Microsoft, Adobe, VMware...
  vendor_id UUID REFERENCES public.vendors(id) ON DELETE SET NULL,
  license_type TEXT, -- Perpetual, Subscription, Volume, OEM, Trial
  license_key TEXT,
  seats_total INT NOT NULL DEFAULT 1,
  seats_used INT NOT NULL DEFAULT 0,
  purchase_date DATE,
  start_date DATE,
  expiry_date DATE,
  cost NUMERIC(14,2) DEFAULT 0,
  currency TEXT DEFAULT 'INR',
  po_id UUID REFERENCES public.purchase_orders(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'Active', -- Active, Expired, Cancelled
  notes TEXT,
  attachments JSONB DEFAULT '[]'::jsonb,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.software_licenses TO authenticated;
GRANT ALL ON public.software_licenses TO service_role;
ALTER TABLE public.software_licenses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read licenses" ON public.software_licenses FOR SELECT TO authenticated USING (true);
CREATE POLICY "manager write licenses" ON public.software_licenses FOR ALL TO authenticated USING (public.is_admin_or_manager(auth.uid())) WITH CHECK (public.is_admin_or_manager(auth.uid()));
CREATE TRIGGER trg_licenses_updated_at BEFORE UPDATE ON public.software_licenses FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.license_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_id UUID NOT NULL REFERENCES public.software_licenses(id) ON DELETE CASCADE,
  assigned_to_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  assigned_to_name TEXT,
  assigned_to_email TEXT,
  device_hostname TEXT,
  assigned_date DATE NOT NULL DEFAULT CURRENT_DATE,
  revoked_date DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.license_assignments TO authenticated;
GRANT ALL ON public.license_assignments TO service_role;
ALTER TABLE public.license_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read assignments" ON public.license_assignments FOR SELECT TO authenticated USING (true);
CREATE POLICY "manager write assignments" ON public.license_assignments FOR ALL TO authenticated USING (public.is_admin_or_manager(auth.uid())) WITH CHECK (public.is_admin_or_manager(auth.uid()));

-- ---------------------------------------------------------------------------
-- 6. AMC CONTRACTS
-- ---------------------------------------------------------------------------
CREATE TABLE public.amc_contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_number TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  vendor_id UUID REFERENCES public.vendors(id) ON DELETE SET NULL,
  asset_id UUID REFERENCES public.assets(id) ON DELETE SET NULL,
  contract_type TEXT, -- Comprehensive, Non-comprehensive, Warranty Extension
  coverage_level TEXT, -- 24x7, 8x5xNBD, Business Hours
  start_date DATE,
  end_date DATE,
  cost NUMERIC(14,2) DEFAULT 0,
  currency TEXT DEFAULT 'INR',
  renewal_reminder_days INT DEFAULT 30,
  auto_renew BOOLEAN DEFAULT false,
  terms TEXT,
  status TEXT NOT NULL DEFAULT 'Active', -- Active, Expiring, Expired, Cancelled
  attachments JSONB DEFAULT '[]'::jsonb,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.amc_contracts TO authenticated;
GRANT ALL ON public.amc_contracts TO service_role;
ALTER TABLE public.amc_contracts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read amc" ON public.amc_contracts FOR SELECT TO authenticated USING (true);
CREATE POLICY "manager write amc" ON public.amc_contracts FOR ALL TO authenticated USING (public.is_admin_or_manager(auth.uid())) WITH CHECK (public.is_admin_or_manager(auth.uid()));
CREATE TRIGGER trg_amc_updated_at BEFORE UPDATE ON public.amc_contracts FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ---------------------------------------------------------------------------
-- 7. MAINTENANCE
-- ---------------------------------------------------------------------------
CREATE TABLE public.maintenance_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID REFERENCES public.assets(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  schedule_type TEXT, -- Preventive, Predictive, Corrective, Inspection
  frequency TEXT, -- Daily, Weekly, Monthly, Quarterly, Yearly
  next_due_date DATE,
  last_completed_date DATE,
  assigned_to UUID REFERENCES auth.users(id),
  assigned_to_name TEXT,
  vendor_id UUID REFERENCES public.vendors(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.maintenance_schedules TO authenticated;
GRANT ALL ON public.maintenance_schedules TO service_role;
ALTER TABLE public.maintenance_schedules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read maint sched" ON public.maintenance_schedules FOR SELECT TO authenticated USING (true);
CREATE POLICY "manager write maint sched" ON public.maintenance_schedules FOR ALL TO authenticated USING (public.is_admin_or_manager(auth.uid())) WITH CHECK (public.is_admin_or_manager(auth.uid()));
CREATE TRIGGER trg_msched_updated_at BEFORE UPDATE ON public.maintenance_schedules FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.maintenance_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID REFERENCES public.maintenance_schedules(id) ON DELETE SET NULL,
  asset_id UUID REFERENCES public.assets(id) ON DELETE CASCADE,
  performed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  performed_by UUID REFERENCES auth.users(id),
  performed_by_name TEXT,
  vendor_id UUID REFERENCES public.vendors(id) ON DELETE SET NULL,
  work_type TEXT, -- Preventive, Repair, Replacement, Inspection
  work_done TEXT,
  parts_replaced TEXT,
  cost NUMERIC(14,2) DEFAULT 0,
  downtime_hours NUMERIC DEFAULT 0,
  next_due_date DATE,
  attachments JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.maintenance_logs TO authenticated;
GRANT ALL ON public.maintenance_logs TO service_role;
ALTER TABLE public.maintenance_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read maint logs" ON public.maintenance_logs FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth insert maint logs" ON public.maintenance_logs FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "manager update maint logs" ON public.maintenance_logs FOR UPDATE TO authenticated USING (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "admin delete maint logs" ON public.maintenance_logs FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- ---------------------------------------------------------------------------
-- 8. SLA POLICIES + TICKET EXTENSIONS
-- ---------------------------------------------------------------------------
CREATE TABLE public.sla_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  priority TEXT NOT NULL, -- Low, Medium, High, Critical
  response_hours NUMERIC NOT NULL DEFAULT 4,
  resolution_hours NUMERIC NOT NULL DEFAULT 24,
  business_hours_only BOOLEAN DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sla_policies TO authenticated;
GRANT ALL ON public.sla_policies TO service_role;
ALTER TABLE public.sla_policies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read sla" ON public.sla_policies FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin write sla" ON public.sla_policies FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER trg_sla_updated_at BEFORE UPDATE ON public.sla_policies FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Seed default SLA policies
INSERT INTO public.sla_policies (name, priority, response_hours, resolution_hours, description) VALUES
  ('Critical - 1h/4h', 'Critical', 1, 4, 'System down or major impact'),
  ('High - 2h/8h', 'High', 2, 8, 'Significant impact to work'),
  ('Medium - 4h/24h', 'Medium', 4, 24, 'Standard requests'),
  ('Low - 8h/72h', 'Low', 8, 72, 'Minor issues and requests');

-- Extend tickets
ALTER TABLE public.tickets
  ADD COLUMN IF NOT EXISTS sla_policy_id UUID REFERENCES public.sla_policies(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS category TEXT,
  ADD COLUMN IF NOT EXISTS subcategory TEXT,
  ADD COLUMN IF NOT EXISTS impact TEXT DEFAULT 'Medium',
  ADD COLUMN IF NOT EXISTS urgency TEXT DEFAULT 'Medium',
  ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS assigned_to_name TEXT,
  ADD COLUMN IF NOT EXISTS first_response_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS resolution_notes TEXT,
  ADD COLUMN IF NOT EXISTS kb_article_id UUID REFERENCES public.help_articles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS due_at TIMESTAMPTZ;

-- ---------------------------------------------------------------------------
-- 9. NOTIFICATIONS + PREFERENCES + SETTINGS
-- ---------------------------------------------------------------------------
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type TEXT NOT NULL, -- warranty, license, ticket, approval, low_stock, amc, maintenance, info
  priority TEXT NOT NULL DEFAULT 'normal', -- low, normal, high, urgent
  title TEXT NOT NULL,
  message TEXT,
  link TEXT,
  entity_type TEXT,
  entity_id UUID,
  is_read BOOLEAN NOT NULL DEFAULT false,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own read notifications" ON public.notifications FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "auth insert notifications" ON public.notifications FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "own update notifications" ON public.notifications FOR UPDATE TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own delete notifications" ON public.notifications FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE TABLE public.notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email_enabled BOOLEAN NOT NULL DEFAULT true,
  in_app_enabled BOOLEAN NOT NULL DEFAULT true,
  warranty_alerts BOOLEAN NOT NULL DEFAULT true,
  license_alerts BOOLEAN NOT NULL DEFAULT true,
  amc_alerts BOOLEAN NOT NULL DEFAULT true,
  ticket_alerts BOOLEAN NOT NULL DEFAULT true,
  approval_alerts BOOLEAN NOT NULL DEFAULT true,
  low_stock_alerts BOOLEAN NOT NULL DEFAULT true,
  maintenance_alerts BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notification_preferences TO authenticated;
GRANT ALL ON public.notification_preferences TO service_role;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own read prefs" ON public.notification_preferences FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own upsert prefs" ON public.notification_preferences FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "own update prefs" ON public.notification_preferences FOR UPDATE TO authenticated USING (user_id = auth.uid());

CREATE TABLE public.app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  description TEXT,
  updated_by UUID REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.app_settings TO authenticated;
GRANT ALL ON public.app_settings TO service_role;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read settings" ON public.app_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin write settings" ON public.app_settings FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

INSERT INTO public.app_settings (key, value, description) VALUES
  ('company', '{"name":"Your Company","email":"","phone":"","address":"","currency":"INR","timezone":"Asia/Kolkata"}'::jsonb, 'Organization profile'),
  ('procurement', '{"pr_approval_required":true,"po_approval_threshold":50000,"default_payment_terms":"Net 30"}'::jsonb, 'Procurement rules'),
  ('notifications', '{"warranty_days":[90,60,30],"license_days":[60,30,15],"amc_days":[60,30,15]}'::jsonb, 'Alert lead times')
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 10. Barcode/QR data on assets
-- ---------------------------------------------------------------------------
ALTER TABLE public.assets
  ADD COLUMN IF NOT EXISTS barcode_value TEXT,
  ADD COLUMN IF NOT EXISTS qr_value TEXT,
  ADD COLUMN IF NOT EXISTS hostname TEXT,
  ADD COLUMN IF NOT EXISTS mac_address TEXT;
