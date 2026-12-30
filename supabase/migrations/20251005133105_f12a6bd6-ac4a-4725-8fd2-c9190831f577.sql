-- Phase 1: Storage Bucket Security - RLS Policies for invoices bucket
CREATE POLICY "Admins and managers can view invoices"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'invoices' AND
    is_admin_or_manager(auth.uid())
  );

CREATE POLICY "Admins and managers can upload invoices"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'invoices' AND
    is_admin_or_manager(auth.uid())
  );

CREATE POLICY "Admins and managers can update invoices"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'invoices' AND
    is_admin_or_manager(auth.uid())
  );

CREATE POLICY "Admins can delete invoices"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'invoices' AND
    has_role(auth.uid(), 'admin')
  );

-- Phase 3: Audit Logging Table
CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action VARCHAR(100) NOT NULL,
  table_name VARCHAR(100),
  record_id UUID,
  old_data JSONB,
  new_data JSONB,
  ip_address INET,
  user_agent TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS on audit_logs
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Only admins can view audit logs
CREATE POLICY "Admins can view audit logs"
  ON public.audit_logs FOR SELECT
  USING (has_role(auth.uid(), 'admin'));

-- System can insert audit logs (security definer functions will handle this)
CREATE POLICY "System can insert audit logs"
  ON public.audit_logs FOR INSERT
  WITH CHECK (true);

-- Create index for faster queries
CREATE INDEX idx_audit_logs_user_id ON public.audit_logs(user_id);
CREATE INDEX idx_audit_logs_action ON public.audit_logs(action);
CREATE INDEX idx_audit_logs_created_at ON public.audit_logs(created_at DESC);

-- Phase 3: Review and update foreign key constraints
-- Update assets table foreign key with CASCADE
ALTER TABLE public.assets DROP CONSTRAINT IF EXISTS assets_invoice_id_fkey;
ALTER TABLE public.assets ADD CONSTRAINT assets_invoice_id_fkey 
  FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE CASCADE;

ALTER TABLE public.assets DROP CONSTRAINT IF EXISTS assets_asset_type_id_fkey;
ALTER TABLE public.assets ADD CONSTRAINT assets_asset_type_id_fkey 
  FOREIGN KEY (asset_type_id) REFERENCES public.asset_types(id) ON DELETE SET NULL;

-- Update employee_assets table foreign key with CASCADE
ALTER TABLE public.employee_assets DROP CONSTRAINT IF EXISTS employee_assets_asset_id_fkey;
ALTER TABLE public.employee_assets ADD CONSTRAINT employee_assets_asset_id_fkey 
  FOREIGN KEY (asset_id) REFERENCES public.assets(id) ON DELETE CASCADE;

-- Update invoices table foreign key with CASCADE
ALTER TABLE public.invoices DROP CONSTRAINT IF EXISTS invoices_po_id_fkey;
ALTER TABLE public.invoices ADD CONSTRAINT invoices_po_id_fkey 
  FOREIGN KEY (po_id) REFERENCES public.purchase_orders(id) ON DELETE CASCADE;

-- Update purchase_orders table foreign key with CASCADE
ALTER TABLE public.purchase_orders DROP CONSTRAINT IF EXISTS purchase_orders_vendor_id_fkey;
ALTER TABLE public.purchase_orders ADD CONSTRAINT purchase_orders_vendor_id_fkey 
  FOREIGN KEY (vendor_id) REFERENCES public.vendors(id) ON DELETE CASCADE;

-- Update vendor_payments table foreign keys with CASCADE
ALTER TABLE public.vendor_payments DROP CONSTRAINT IF EXISTS vendor_payments_vendor_id_fkey;
ALTER TABLE public.vendor_payments ADD CONSTRAINT vendor_payments_vendor_id_fkey 
  FOREIGN KEY (vendor_id) REFERENCES public.vendors(id) ON DELETE CASCADE;

ALTER TABLE public.vendor_payments DROP CONSTRAINT IF EXISTS vendor_payments_invoice_id_fkey;
ALTER TABLE public.vendor_payments ADD CONSTRAINT vendor_payments_invoice_id_fkey 
  FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE SET NULL;

-- Update GRN and PRN table foreign keys with CASCADE
ALTER TABLE public.grn DROP CONSTRAINT IF EXISTS grn_po_id_fkey;
ALTER TABLE public.grn ADD CONSTRAINT grn_po_id_fkey 
  FOREIGN KEY (po_id) REFERENCES public.purchase_orders(id) ON DELETE CASCADE;

ALTER TABLE public.prn DROP CONSTRAINT IF EXISTS prn_po_id_fkey;
ALTER TABLE public.prn ADD CONSTRAINT prn_po_id_fkey 
  FOREIGN KEY (po_id) REFERENCES public.purchase_orders(id) ON DELETE CASCADE;

-- Update asset_write_off table foreign key with CASCADE
ALTER TABLE public.asset_write_off DROP CONSTRAINT IF EXISTS asset_write_off_asset_id_fkey;
ALTER TABLE public.asset_write_off ADD CONSTRAINT asset_write_off_asset_id_fkey 
  FOREIGN KEY (asset_id) REFERENCES public.assets(id) ON DELETE CASCADE;