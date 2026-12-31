-- Product and service catalog
CREATE TABLE IF NOT EXISTS public.catalog_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku text NOT NULL,
  name text NOT NULL,
  item_type text NOT NULL DEFAULT 'product' CHECK (item_type IN ('product', 'service')),
  category text,
  description text,
  unit_of_measure text NOT NULL DEFAULT 'unit',
  specifications jsonb NOT NULL DEFAULT '{}'::jsonb,
  preferred_vendor_id uuid REFERENCES public.vendors(id),
  contract_price numeric(18,2),
  reorder_threshold numeric(18,4) NOT NULL DEFAULT 0,
  hsn_sac_code text,
  gst_rate numeric(5,2),
  active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sku)
);

-- Supplier performance scorecards
CREATE TABLE IF NOT EXISTS public.supplier_scorecards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES public.vendors(id) ON DELETE CASCADE,
  period_start date NOT NULL,
  period_end date NOT NULL,
  delivery_score numeric(5,2) CHECK (delivery_score BETWEEN 0 AND 100),
  quality_score numeric(5,2) CHECK (quality_score BETWEEN 0 AND 100),
  price_score numeric(5,2) CHECK (price_score BETWEEN 0 AND 100),
  response_score numeric(5,2) CHECK (response_score BETWEEN 0 AND 100),
  compliance_score numeric(5,2) CHECK (compliance_score BETWEEN 0 AND 100),
  overall_score numeric(5,2) GENERATED ALWAYS AS (
    COALESCE(delivery_score, 0) * 0.25 +
    COALESCE(quality_score, 0) * 0.25 +
    COALESCE(price_score, 0) * 0.20 +
    COALESCE(response_score, 0) * 0.15 +
    COALESCE(compliance_score, 0) * 0.15
  ) STORED,
  notes text,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Tax and reconciliation configuration
CREATE TABLE IF NOT EXISTS public.gst_tax_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL,
  entity_id uuid,
  gstin text,
  hsn_sac_code text,
  cgst_rate numeric(5,2) NOT NULL DEFAULT 0,
  sgst_rate numeric(5,2) NOT NULL DEFAULT 0,
  igst_rate numeric(5,2) NOT NULL DEFAULT 0,
  taxable_amount numeric(18,2) NOT NULL DEFAULT 0,
  total_tax numeric(18,2) NOT NULL DEFAULT 0,
  is_inter_state boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payment_reconciliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_payment_id uuid REFERENCES public.vendor_payments(id) ON DELETE SET NULL,
  utr_reference text,
  bank_reference text,
  bank_statement_date date,
  reconciled_amount numeric(18,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'matched', 'partial', 'failed', 'reversed')),
  failure_reason text,
  remittance_advice text,
  reconciled_by uuid REFERENCES auth.users(id),
  reconciled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Configurable workflow and risk foundations
CREATE TABLE IF NOT EXISTS public.workflow_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  entity_type text NOT NULL,
  definition jsonb NOT NULL DEFAULT '{"steps":[],"rules":[]}'::jsonb,
  active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.supplier_risk_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES public.vendors(id) ON DELETE CASCADE,
  risk_type text NOT NULL,
  risk_level text NOT NULL CHECK (risk_level IN ('low', 'medium', 'high', 'critical')),
  evidence text,
  assessed_by uuid REFERENCES auth.users(id),
  assessed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.contract_obligations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid,
  title text NOT NULL,
  description text,
  due_date date,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'complete', 'overdue')),
  owner_id uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.procurement_webhooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  endpoint_url text NOT NULL,
  event_type text NOT NULL,
  secret_token text,
  active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.catalog_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_scorecards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gst_tax_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workflow_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_risk_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contract_obligations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.procurement_webhooks ENABLE ROW LEVEL SECURITY;

-- Drop accumulated broad policies before adding role-scoped policies.
DO $$
DECLARE p record;
BEGIN
  FOR p IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'catalog_items','supplier_scorecards','gst_tax_records','payment_reconciliations',
        'workflow_definitions','supplier_risk_assessments','contract_obligations','procurement_webhooks'
      )
  LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
  END LOOP;
END $$;

CREATE POLICY "managers manage catalog" ON public.catalog_items
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE POLICY "managers manage supplier scorecards" ON public.supplier_scorecards
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE POLICY "managers manage tax records" ON public.gst_tax_records
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE POLICY "managers manage reconciliations" ON public.payment_reconciliations
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE POLICY "admins manage workflows" ON public.workflow_definitions
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "managers manage supplier risk" ON public.supplier_risk_assessments
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE POLICY "managers manage contract obligations" ON public.contract_obligations
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE POLICY "admins manage procurement webhooks" ON public.procurement_webhooks
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER update_catalog_items_updated_at
  BEFORE UPDATE ON public.catalog_items
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_workflow_definitions_updated_at
  BEFORE UPDATE ON public.workflow_definitions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
