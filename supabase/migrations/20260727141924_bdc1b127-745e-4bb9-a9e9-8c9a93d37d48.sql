
-- 1. Invoice enhancements
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS taxable_amount numeric,
  ADD COLUMN IF NOT EXISTS discount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS freight numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cgst_pct numeric,
  ADD COLUMN IF NOT EXISTS cgst_amount numeric,
  ADD COLUMN IF NOT EXISTS sgst_pct numeric,
  ADD COLUMN IF NOT EXISTS sgst_amount numeric,
  ADD COLUMN IF NOT EXISTS igst_pct numeric,
  ADD COLUMN IF NOT EXISTS igst_amount numeric,
  ADD COLUMN IF NOT EXISTS tds_pct numeric,
  ADD COLUMN IF NOT EXISTS tds_amount numeric,
  ADD COLUMN IF NOT EXISTS round_off numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS due_date date,
  ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS approved_by uuid,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS approval_notes text,
  ADD COLUMN IF NOT EXISTS duplicate_of_invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS vendor_id uuid REFERENCES public.vendors(id) ON DELETE SET NULL;

-- Duplicate invoice guard (same vendor + invoice_number = duplicate)
CREATE UNIQUE INDEX IF NOT EXISTS invoices_vendor_number_unique
  ON public.invoices (vendor_id, upper(btrim(invoice_number)))
  WHERE vendor_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS invoices_due_date_idx ON public.invoices(due_date) WHERE due_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS invoices_approval_status_idx ON public.invoices(approval_status);

-- 2. Credit / Debit notes
CREATE TABLE IF NOT EXISTS public.credit_debit_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_number text NOT NULL,
  note_type text NOT NULL CHECK (note_type IN ('credit','debit')),
  invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  vendor_id uuid REFERENCES public.vendors(id) ON DELETE SET NULL,
  note_date date NOT NULL DEFAULT CURRENT_DATE,
  reason text,
  taxable_amount numeric NOT NULL DEFAULT 0,
  tax_amount numeric NOT NULL DEFAULT 0,
  total_amount numeric NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'INR',
  status text NOT NULL DEFAULT 'draft',
  attachment_url text,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS credit_debit_notes_number_unique
  ON public.credit_debit_notes (upper(btrim(note_number)));
CREATE INDEX IF NOT EXISTS credit_debit_notes_invoice_idx ON public.credit_debit_notes(invoice_id);
CREATE INDEX IF NOT EXISTS credit_debit_notes_vendor_idx ON public.credit_debit_notes(vendor_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.credit_debit_notes TO authenticated;
GRANT ALL ON public.credit_debit_notes TO service_role;

ALTER TABLE public.credit_debit_notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cdn_select_authenticated"
  ON public.credit_debit_notes FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "cdn_insert_own_or_priv"
  ON public.credit_debit_notes FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = created_by OR public.is_admin_or_manager(auth.uid())
  );

CREATE POLICY "cdn_update_own_or_priv"
  ON public.credit_debit_notes FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = created_by OR public.is_admin_or_manager(auth.uid())
  )
  WITH CHECK (
    auth.uid() = created_by OR public.is_admin_or_manager(auth.uid())
  );

CREATE POLICY "cdn_delete_priv"
  ON public.credit_debit_notes FOR DELETE
  TO authenticated
  USING (public.is_admin_or_manager(auth.uid()));

CREATE TRIGGER trg_credit_debit_notes_updated
  BEFORE UPDATE ON public.credit_debit_notes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_credit_debit_notes_created_by
  BEFORE INSERT ON public.credit_debit_notes
  FOR EACH ROW EXECUTE FUNCTION public.set_created_by();
