
-- ============ SEQUENCES + NUMBER GENERATORS ============
CREATE SEQUENCE IF NOT EXISTS public.grn_number_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.prn_number_seq START 1;

CREATE OR REPLACE FUNCTION public.generate_grn_number()
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n bigint;
BEGIN
  n := nextval('public.grn_number_seq');
  RETURN 'GRN-' || to_char(now(), 'YYYY') || '-' || lpad(n::text, 6, '0');
END; $$;

CREATE OR REPLACE FUNCTION public.generate_prn_number()
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n bigint;
BEGIN
  n := nextval('public.prn_number_seq');
  RETURN 'PRN-' || to_char(now(), 'YYYY') || '-' || lpad(n::text, 6, '0');
END; $$;

-- ============ GRN COLUMN ADDITIONS ============
ALTER TABLE public.grn
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'Draft',
  ADD COLUMN IF NOT EXISTS warehouse text,
  ADD COLUMN IF NOT EXISTS delivery_challan text,
  ADD COLUMN IF NOT EXISTS subtotal numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tax_total numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS freight numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS grand_total numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS inspection_packaging_ok boolean,
  ADD COLUMN IF NOT EXISTS inspection_physical_ok boolean,
  ADD COLUMN IF NOT EXISTS inspection_working_ok boolean,
  ADD COLUMN IF NOT EXISTS inspection_accessories_ok boolean,
  ADD COLUMN IF NOT EXISTS inspection_serial_ok boolean,
  ADD COLUMN IF NOT EXISTS inspection_config_ok boolean,
  ADD COLUMN IF NOT EXISTS inspection_cosmetic_ok boolean,
  ADD COLUMN IF NOT EXISTS inspection_result text,
  ADD COLUMN IF NOT EXISTS inspector_name text,
  ADD COLUMN IF NOT EXISTS inspection_date date,
  ADD COLUMN IF NOT EXISTS inspection_remarks text,
  ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS invoice_id uuid;

ALTER TABLE public.grn DROP CONSTRAINT IF EXISTS grn_invoice_fk;
ALTER TABLE public.grn ADD CONSTRAINT grn_invoice_fk
  FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE SET NULL;

ALTER TABLE public.grn DROP CONSTRAINT IF EXISTS grn_status_check;
ALTER TABLE public.grn ADD CONSTRAINT grn_status_check
  CHECK (status IN ('Draft','Pending Inspection','Approved','Partially Received','Completed','Cancelled','Rejected'));

ALTER TABLE public.grn DROP CONSTRAINT IF EXISTS grn_inspection_result_check;
ALTER TABLE public.grn ADD CONSTRAINT grn_inspection_result_check
  CHECK (inspection_result IS NULL OR inspection_result IN ('Accepted','Rejected','Hold','Partial Acceptance'));

-- ============ GRN LINE ITEMS ============
CREATE TABLE IF NOT EXISTS public.grn_line_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grn_id uuid NOT NULL REFERENCES public.grn(id) ON DELETE CASCADE,
  po_line_item_id uuid REFERENCES public.po_line_items(id) ON DELETE SET NULL,
  item_code text,
  description text,
  ordered_qty numeric NOT NULL DEFAULT 0,
  received_qty numeric NOT NULL DEFAULT 0,
  accepted_qty numeric NOT NULL DEFAULT 0,
  rejected_qty numeric NOT NULL DEFAULT 0,
  unit_price numeric NOT NULL DEFAULT 0,
  tax_pct numeric NOT NULL DEFAULT 0,
  serial_number text,
  asset_tag text,
  batch_number text,
  manufacture_date date,
  expiry_date date,
  warranty_start date,
  warranty_end date,
  condition text,
  location text,
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.grn_line_items TO authenticated;
GRANT ALL ON public.grn_line_items TO service_role;
ALTER TABLE public.grn_line_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins and managers can manage grn_line_items"
  ON public.grn_line_items FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));
CREATE INDEX IF NOT EXISTS idx_grn_line_items_grn ON public.grn_line_items(grn_id);
CREATE INDEX IF NOT EXISTS idx_grn_line_items_serial ON public.grn_line_items(serial_number);
CREATE TRIGGER update_grn_line_items_updated_at BEFORE UPDATE ON public.grn_line_items
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ PRN COLUMN ADDITIONS ============
ALTER TABLE public.prn
  ADD COLUMN IF NOT EXISTS grn_id uuid,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'Draft',
  ADD COLUMN IF NOT EXISTS reason text,
  ADD COLUMN IF NOT EXISTS replacement_required boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS refund_required boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS credit_note_required boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS courier text,
  ADD COLUMN IF NOT EXISTS tracking_number text,
  ADD COLUMN IF NOT EXISTS expected_replacement_date date,
  ADD COLUMN IF NOT EXISTS received_date date,
  ADD COLUMN IF NOT EXISTS subtotal numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS grand_total numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.prn DROP CONSTRAINT IF EXISTS prn_grn_fk;
ALTER TABLE public.prn ADD CONSTRAINT prn_grn_fk
  FOREIGN KEY (grn_id) REFERENCES public.grn(id) ON DELETE SET NULL;

ALTER TABLE public.prn DROP CONSTRAINT IF EXISTS prn_status_check;
ALTER TABLE public.prn ADD CONSTRAINT prn_status_check
  CHECK (status IN ('Draft','Pending Approval','Approved','Returned','Replacement Received','Closed','Cancelled'));

ALTER TABLE public.prn DROP CONSTRAINT IF EXISTS prn_reason_check;
ALTER TABLE public.prn ADD CONSTRAINT prn_reason_check
  CHECK (reason IS NULL OR reason IN ('Damaged','Wrong Item','Wrong Specification','Short Life','Expired','DOA','Quality Failure','Duplicate Delivery','Excess Quantity'));

-- ============ PRN LINE ITEMS ============
CREATE TABLE IF NOT EXISTS public.prn_line_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prn_id uuid NOT NULL REFERENCES public.prn(id) ON DELETE CASCADE,
  grn_line_item_id uuid REFERENCES public.grn_line_items(id) ON DELETE SET NULL,
  item_code text,
  description text,
  returned_qty numeric NOT NULL DEFAULT 0,
  unit_price numeric NOT NULL DEFAULT 0,
  serial_number text,
  condition text,
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.prn_line_items TO authenticated;
GRANT ALL ON public.prn_line_items TO service_role;
ALTER TABLE public.prn_line_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins and managers can manage prn_line_items"
  ON public.prn_line_items FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));
CREATE INDEX IF NOT EXISTS idx_prn_line_items_prn ON public.prn_line_items(prn_id);
CREATE TRIGGER update_prn_line_items_updated_at BEFORE UPDATE ON public.prn_line_items
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ STOCK MOVEMENTS ============
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  movement_type text NOT NULL,
  asset_id uuid REFERENCES public.assets(id) ON DELETE SET NULL,
  item_description text,
  serial_number text,
  quantity numeric NOT NULL DEFAULT 1,
  location text,
  reference_type text,
  reference_id uuid,
  reference_number text,
  notes text,
  user_id uuid,
  movement_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.stock_movements ADD CONSTRAINT stock_movements_type_check
  CHECK (movement_type IN ('Purchase','Receipt','Transfer','Return','Adjustment','Write Off','Disposal'));
GRANT SELECT ON public.stock_movements TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.stock_movements TO authenticated;
GRANT ALL ON public.stock_movements TO service_role;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can read stock_movements"
  ON public.stock_movements FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins and managers can write stock_movements"
  ON public.stock_movements FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "Admins and managers can update stock_movements"
  ON public.stock_movements FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "Admins and managers can delete stock_movements"
  ON public.stock_movements FOR DELETE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()));
CREATE INDEX IF NOT EXISTS idx_stock_movements_date ON public.stock_movements(movement_date DESC);
CREATE INDEX IF NOT EXISTS idx_stock_movements_ref ON public.stock_movements(reference_type, reference_id);

-- ============ THREE-WAY MATCH VIEW ============
CREATE OR REPLACE VIEW public.three_way_match AS
SELECT
  po.id AS po_id,
  po.po_number,
  po.vendor_id,
  COALESCE(SUM(DISTINCT poli.amount), 0) AS po_total,
  COALESCE((SELECT SUM(gli.accepted_qty * gli.unit_price)
            FROM public.grn g JOIN public.grn_line_items gli ON gli.grn_id = g.id
            WHERE g.po_id = po.id AND g.status IN ('Approved','Completed')), 0) AS grn_accepted_value,
  COALESCE((SELECT SUM(inv.total_amount) FROM public.invoices inv WHERE inv.po_id = po.id), 0) AS invoice_total,
  CASE
    WHEN COALESCE((SELECT SUM(gli.accepted_qty * gli.unit_price)
                   FROM public.grn g JOIN public.grn_line_items gli ON gli.grn_id = g.id
                   WHERE g.po_id = po.id AND g.status IN ('Approved','Completed')), 0) = 0 THEN 'No GRN'
    WHEN abs(
      COALESCE((SELECT SUM(gli.accepted_qty * gli.unit_price)
                FROM public.grn g JOIN public.grn_line_items gli ON gli.grn_id = g.id
                WHERE g.po_id = po.id AND g.status IN ('Approved','Completed')), 0)
      - COALESCE((SELECT SUM(inv.total_amount) FROM public.invoices inv WHERE inv.po_id = po.id), 0)
    ) < 0.01 THEN 'Matched'
    ELSE 'Mismatch'
  END AS match_status
FROM public.purchase_orders po
LEFT JOIN public.po_line_items poli ON poli.po_id = po.id
GROUP BY po.id, po.po_number, po.vendor_id;

GRANT SELECT ON public.three_way_match TO authenticated;
