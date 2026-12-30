
-- =========================================================================
-- 1. Add created_by columns where missing
-- =========================================================================
ALTER TABLE public.assets                 ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.invoices               ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.purchase_orders        ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.po_line_items          ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.quotations             ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.grn                    ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.grn_line_items         ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.prn                    ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.prn_line_items         ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.employee_assets        ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.warehouses             ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.warehouse_locations    ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.stock_transfer_items   ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.stock_adjustment_items ADD COLUMN IF NOT EXISTS created_by uuid;

-- Backfill NULL owners with the first admin as a system placeholder so RLS reads keep working.
DO $$
DECLARE
  system_owner uuid;
BEGIN
  SELECT user_id INTO system_owner
  FROM public.user_roles
  WHERE role = 'admin'
  ORDER BY user_id
  LIMIT 1;

  IF system_owner IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.assets                 SET created_by = system_owner WHERE created_by IS NULL;
  UPDATE public.invoices               SET created_by = system_owner WHERE created_by IS NULL;
  UPDATE public.purchase_orders        SET created_by = system_owner WHERE created_by IS NULL;
  UPDATE public.po_line_items          SET created_by = system_owner WHERE created_by IS NULL;
  UPDATE public.quotations             SET created_by = system_owner WHERE created_by IS NULL;
  UPDATE public.grn                    SET created_by = system_owner WHERE created_by IS NULL;
  UPDATE public.grn_line_items         SET created_by = system_owner WHERE created_by IS NULL;
  UPDATE public.prn                    SET created_by = system_owner WHERE created_by IS NULL;
  UPDATE public.prn_line_items         SET created_by = system_owner WHERE created_by IS NULL;
  UPDATE public.employee_assets        SET created_by = system_owner WHERE created_by IS NULL;
  UPDATE public.warehouses             SET created_by = system_owner WHERE created_by IS NULL;
  UPDATE public.warehouse_locations    SET created_by = system_owner WHERE created_by IS NULL;
  UPDATE public.stock_transfer_items   SET created_by = system_owner WHERE created_by IS NULL;
  UPDATE public.stock_adjustment_items SET created_by = system_owner WHERE created_by IS NULL;
  UPDATE public.amc_contracts          SET created_by = system_owner WHERE created_by IS NULL;
  UPDATE public.software_licenses      SET created_by = system_owner WHERE created_by IS NULL;
  UPDATE public.stock_adjustments      SET adjusted_by = system_owner WHERE adjusted_by IS NULL;
  UPDATE public.stock_transfers        SET initiated_by = system_owner WHERE initiated_by IS NULL;
END $$;

-- Auto-set created_by = auth.uid() on insert
CREATE OR REPLACE FUNCTION public.set_created_by()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.created_by IS NULL THEN
    NEW.created_by := auth.uid();
  END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'assets','invoices','purchase_orders','po_line_items','quotations',
    'grn','grn_line_items','prn','prn_line_items','employee_assets',
    'warehouses','warehouse_locations','stock_transfer_items','stock_adjustment_items'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_set_created_by ON public.%I', t);
    EXECUTE format('CREATE TRIGGER trg_set_created_by BEFORE INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_created_by()', t);
  END LOOP;
END $$;

-- =========================================================================
-- 2. Replace permissive policies with owner-or-admin scoping
-- =========================================================================

-- ---- ASSETS ----
DROP POLICY IF EXISTS "Admins and managers can insert assets" ON public.assets;
DROP POLICY IF EXISTS "Admins and managers can update assets" ON public.assets;
DROP POLICY IF EXISTS "Admins and managers can view assets"   ON public.assets;
DROP POLICY IF EXISTS "Admins can delete assets"              ON public.assets;
CREATE POLICY "auth insert assets"        ON public.assets FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "owner or admin read assets"   ON public.assets FOR SELECT TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "owner or admin update assets" ON public.assets FOR UPDATE TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin')) WITH CHECK (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "admin delete assets"          ON public.assets FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'));

-- ---- INVOICES ----
DROP POLICY IF EXISTS "Admins and managers can manage invoices" ON public.invoices;
CREATE POLICY "auth insert invoices"        ON public.invoices FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "owner or admin read invoices"   ON public.invoices FOR SELECT TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "owner or admin update invoices" ON public.invoices FOR UPDATE TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin')) WITH CHECK (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "admin delete invoices"          ON public.invoices FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'));

-- ---- PURCHASE ORDERS ----
DROP POLICY IF EXISTS "Admins and managers can manage purchase orders" ON public.purchase_orders;
CREATE POLICY "auth insert pos"       ON public.purchase_orders FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "owner or admin read pos"   ON public.purchase_orders FOR SELECT TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "owner or admin update pos" ON public.purchase_orders FOR UPDATE TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin')) WITH CHECK (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "admin delete pos"          ON public.purchase_orders FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'));

-- ---- PO LINE ITEMS (scope via parent) ----
DROP POLICY IF EXISTS "Admins and managers can manage po_line_items" ON public.po_line_items;
CREATE POLICY "parent scoped po_line_items" ON public.po_line_items FOR ALL TO authenticated
USING (has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.purchase_orders p WHERE p.id = po_line_items.po_id AND p.created_by = auth.uid()))
WITH CHECK (has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.purchase_orders p WHERE p.id = po_line_items.po_id AND p.created_by = auth.uid()));

-- ---- QUOTATIONS ----
DROP POLICY IF EXISTS "Admins and managers can manage quotations" ON public.quotations;
CREATE POLICY "auth insert quotations"       ON public.quotations FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "owner or admin read quotations"   ON public.quotations FOR SELECT TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "owner or admin update quotations" ON public.quotations FOR UPDATE TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin')) WITH CHECK (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "admin delete quotations"          ON public.quotations FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'));

-- ---- GRN ----
DROP POLICY IF EXISTS "Admins and managers can manage grn" ON public.grn;
CREATE POLICY "auth insert grn"       ON public.grn FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "owner or admin read grn"   ON public.grn FOR SELECT TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "owner or admin update grn" ON public.grn FOR UPDATE TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin')) WITH CHECK (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "admin delete grn"          ON public.grn FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS "Admins and managers can manage grn_line_items" ON public.grn_line_items;
CREATE POLICY "parent scoped grn_line_items" ON public.grn_line_items FOR ALL TO authenticated
USING (has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.grn g WHERE g.id = grn_line_items.grn_id AND g.created_by = auth.uid()))
WITH CHECK (has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.grn g WHERE g.id = grn_line_items.grn_id AND g.created_by = auth.uid()));

-- ---- PRN ----
DROP POLICY IF EXISTS "Admins and managers can manage prn" ON public.prn;
CREATE POLICY "auth insert prn"       ON public.prn FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "owner or admin read prn"   ON public.prn FOR SELECT TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "owner or admin update prn" ON public.prn FOR UPDATE TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin')) WITH CHECK (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "admin delete prn"          ON public.prn FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS "Admins and managers can manage prn_line_items" ON public.prn_line_items;
CREATE POLICY "parent scoped prn_line_items" ON public.prn_line_items FOR ALL TO authenticated
USING (has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.prn p WHERE p.id = prn_line_items.prn_id AND p.created_by = auth.uid()))
WITH CHECK (has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.prn p WHERE p.id = prn_line_items.prn_id AND p.created_by = auth.uid()));

-- ---- EMPLOYEE ASSETS ----
DROP POLICY IF EXISTS "Admins and managers can manage employee assets" ON public.employee_assets;
CREATE POLICY "auth insert emp_assets"       ON public.employee_assets FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "owner or admin read emp_assets"   ON public.employee_assets FOR SELECT TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "owner or admin update emp_assets" ON public.employee_assets FOR UPDATE TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin')) WITH CHECK (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "admin delete emp_assets"          ON public.employee_assets FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'));

-- ---- WAREHOUSES ----
DROP POLICY IF EXISTS "manager read warehouses"  ON public.warehouses;
DROP POLICY IF EXISTS "manager write warehouses" ON public.warehouses;
DROP POLICY IF EXISTS "admin delete warehouses"  ON public.warehouses;
CREATE POLICY "auth insert warehouses"       ON public.warehouses FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "owner or admin read warehouses"   ON public.warehouses FOR SELECT TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "owner or admin update warehouses" ON public.warehouses FOR UPDATE TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin')) WITH CHECK (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "admin delete warehouses"          ON public.warehouses FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'));

-- ---- WAREHOUSE LOCATIONS ----
DROP POLICY IF EXISTS "manager read warehouse_locations"  ON public.warehouse_locations;
DROP POLICY IF EXISTS "manager write warehouse_locations" ON public.warehouse_locations;
CREATE POLICY "auth insert wh_locations"        ON public.warehouse_locations FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "owner or admin read wh_locations"   ON public.warehouse_locations FOR SELECT TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "owner or admin update wh_locations" ON public.warehouse_locations FOR UPDATE TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin')) WITH CHECK (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "admin delete wh_locations"          ON public.warehouse_locations FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'));

-- ---- AMC CONTRACTS (already has created_by) ----
DROP POLICY IF EXISTS "manager read amc"  ON public.amc_contracts;
DROP POLICY IF EXISTS "manager write amc" ON public.amc_contracts;
CREATE POLICY "auth insert amc"       ON public.amc_contracts FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "owner or admin read amc"   ON public.amc_contracts FOR SELECT TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "owner or admin update amc" ON public.amc_contracts FOR UPDATE TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin')) WITH CHECK (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "admin delete amc"          ON public.amc_contracts FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'));

-- ---- SOFTWARE LICENSES ----
DROP POLICY IF EXISTS "manager read licenses"  ON public.software_licenses;
DROP POLICY IF EXISTS "manager write licenses" ON public.software_licenses;
CREATE POLICY "auth insert licenses"       ON public.software_licenses FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "owner or admin read licenses"   ON public.software_licenses FOR SELECT TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "owner or admin update licenses" ON public.software_licenses FOR UPDATE TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin')) WITH CHECK (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "admin delete licenses"          ON public.software_licenses FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'));

-- ---- MAINTENANCE LOGS (scoped to performer) ----
DROP POLICY IF EXISTS "manager read maint logs"   ON public.maintenance_logs;
DROP POLICY IF EXISTS "manager update maint logs" ON public.maintenance_logs;
DROP POLICY IF EXISTS "insert maint logs"         ON public.maintenance_logs;
DROP POLICY IF EXISTS "admin delete maint logs"   ON public.maintenance_logs;
CREATE POLICY "auth insert maint logs"        ON public.maintenance_logs FOR INSERT TO authenticated WITH CHECK (performed_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "owner or admin read maint logs"   ON public.maintenance_logs FOR SELECT TO authenticated USING (performed_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "owner or admin update maint logs" ON public.maintenance_logs FOR UPDATE TO authenticated USING (performed_by = auth.uid() OR has_role(auth.uid(),'admin')) WITH CHECK (performed_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "admin delete maint logs"          ON public.maintenance_logs FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'));

-- ---- MAINTENANCE SCHEDULES (scoped to assignee) ----
DROP POLICY IF EXISTS "manager read maint sched"  ON public.maintenance_schedules;
DROP POLICY IF EXISTS "manager write maint sched" ON public.maintenance_schedules;
CREATE POLICY "auth insert maint sched"       ON public.maintenance_schedules FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "assignee or admin read maint sched"   ON public.maintenance_schedules FOR SELECT TO authenticated USING (assigned_to = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "assignee or admin update maint sched" ON public.maintenance_schedules FOR UPDATE TO authenticated USING (assigned_to = auth.uid() OR has_role(auth.uid(),'admin')) WITH CHECK (assigned_to = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "admin delete maint sched"             ON public.maintenance_schedules FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'));

-- ---- CYCLE COUNTS (scoped to counter) ----
DROP POLICY IF EXISTS "manager read cycle counts"  ON public.cycle_counts;
DROP POLICY IF EXISTS "manager write cycle counts" ON public.cycle_counts;
CREATE POLICY "auth insert cycle counts"       ON public.cycle_counts FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "counter or admin read cycle counts"   ON public.cycle_counts FOR SELECT TO authenticated USING (counted_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "counter or admin update cycle counts" ON public.cycle_counts FOR UPDATE TO authenticated USING (counted_by = auth.uid() OR has_role(auth.uid(),'admin')) WITH CHECK (counted_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "admin delete cycle counts"            ON public.cycle_counts FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'));

-- ---- STOCK ADJUSTMENTS (scoped to adjuster) ----
DROP POLICY IF EXISTS "manager read adjustments"   ON public.stock_adjustments;
DROP POLICY IF EXISTS "manager update adjustments" ON public.stock_adjustments;
DROP POLICY IF EXISTS "manager insert adjustments" ON public.stock_adjustments;
DROP POLICY IF EXISTS "admin delete adjustments"   ON public.stock_adjustments;
CREATE POLICY "auth insert adjustments"       ON public.stock_adjustments FOR INSERT TO authenticated WITH CHECK (adjusted_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "owner or admin read adjustments"   ON public.stock_adjustments FOR SELECT TO authenticated USING (adjusted_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "owner or admin update adjustments" ON public.stock_adjustments FOR UPDATE TO authenticated USING (adjusted_by = auth.uid() OR has_role(auth.uid(),'admin')) WITH CHECK (adjusted_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "admin delete adjustments"          ON public.stock_adjustments FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS "manage adjustment items" ON public.stock_adjustment_items;
CREATE POLICY "parent scoped adjustment items" ON public.stock_adjustment_items FOR ALL TO authenticated
USING (has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.stock_adjustments a WHERE a.id = stock_adjustment_items.adjustment_id AND a.adjusted_by = auth.uid()))
WITH CHECK (has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.stock_adjustments a WHERE a.id = stock_adjustment_items.adjustment_id AND a.adjusted_by = auth.uid()));

-- ---- STOCK TRANSFERS (already scoped to initiator; drop admin/manager broad access) ----
DROP POLICY IF EXISTS "manager insert transfers" ON public.stock_transfers;
DROP POLICY IF EXISTS "manager update transfers" ON public.stock_transfers;
DROP POLICY IF EXISTS "scoped read transfers"    ON public.stock_transfers;
DROP POLICY IF EXISTS "admin delete transfers"   ON public.stock_transfers;
CREATE POLICY "auth insert transfers"       ON public.stock_transfers FOR INSERT TO authenticated WITH CHECK (initiated_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "initiator or admin read transfers"   ON public.stock_transfers FOR SELECT TO authenticated USING (initiated_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "initiator or admin update transfers" ON public.stock_transfers FOR UPDATE TO authenticated USING (initiated_by = auth.uid() OR has_role(auth.uid(),'admin')) WITH CHECK (initiated_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "admin delete transfers"              ON public.stock_transfers FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS "manage transfer items" ON public.stock_transfer_items;
CREATE POLICY "parent scoped transfer items" ON public.stock_transfer_items FOR ALL TO authenticated
USING (has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.stock_transfers t WHERE t.id = stock_transfer_items.transfer_id AND t.initiated_by = auth.uid()))
WITH CHECK (has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.stock_transfers t WHERE t.id = stock_transfer_items.transfer_id AND t.initiated_by = auth.uid()));

-- ---- STOCK MOVEMENTS (scope by created_by; add column) ----
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS created_by uuid;
DO $$
DECLARE system_owner uuid;
BEGIN
  SELECT user_id INTO system_owner FROM public.user_roles WHERE role='admin' ORDER BY user_id LIMIT 1;
  IF system_owner IS NOT NULL THEN
    UPDATE public.stock_movements SET created_by = system_owner WHERE created_by IS NULL;
  END IF;
END $$;
DROP TRIGGER IF EXISTS trg_set_created_by ON public.stock_movements;
CREATE TRIGGER trg_set_created_by BEFORE INSERT ON public.stock_movements FOR EACH ROW EXECUTE FUNCTION public.set_created_by();

DROP POLICY IF EXISTS "Admins and managers can write stock_movements"  ON public.stock_movements;
DROP POLICY IF EXISTS "Admins and managers can update stock_movements" ON public.stock_movements;
DROP POLICY IF EXISTS "Admins and managers can delete stock_movements" ON public.stock_movements;
DROP POLICY IF EXISTS "Managers read stock_movements"                  ON public.stock_movements;
CREATE POLICY "auth insert stock_movements"       ON public.stock_movements FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "owner or admin read stock_movements"   ON public.stock_movements FOR SELECT TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "owner or admin update stock_movements" ON public.stock_movements FOR UPDATE TO authenticated USING (created_by = auth.uid() OR has_role(auth.uid(),'admin')) WITH CHECK (created_by = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "admin delete stock_movements"          ON public.stock_movements FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'));
