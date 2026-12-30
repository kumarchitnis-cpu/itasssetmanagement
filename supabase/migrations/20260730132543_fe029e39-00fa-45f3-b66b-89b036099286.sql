
CREATE SEQUENCE IF NOT EXISTS public.contract_number_seq START 1;

CREATE OR REPLACE FUNCTION public.generate_contract_number()
RETURNS text LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE n bigint;
BEGIN
  n := nextval('public.contract_number_seq');
  RETURN 'CTR-' || to_char(now(), 'YYYY') || '-' || lpad(n::text, 6, '0');
END; $$;

CREATE TABLE IF NOT EXISTS public.contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_number text NOT NULL DEFAULT public.generate_contract_number(),
  title text NOT NULL,
  contract_type text NOT NULL DEFAULT 'Other',
  description text,
  vendor_id uuid REFERENCES public.vendors(id) ON DELETE SET NULL,
  asset_id uuid REFERENCES public.assets(id) ON DELETE SET NULL,
  amc_contract_id uuid REFERENCES public.amc_contracts(id) ON DELETE SET NULL,
  warranty_end_date date,
  start_date date,
  end_date date,
  contract_value numeric DEFAULT 0,
  currency text DEFAULT 'INR',
  payment_terms text,
  status text NOT NULL DEFAULT 'draft',
  -- renewal
  auto_renew boolean NOT NULL DEFAULT false,
  renewal_notice_days integer NOT NULL DEFAULT 30,
  renewal_status text NOT NULL DEFAULT 'not_started',
  renewed_from_id uuid REFERENCES public.contracts(id) ON DELETE SET NULL,
  renewed_to_id uuid REFERENCES public.contracts(id) ON DELETE SET NULL,
  -- SLA
  sla_response_hours integer,
  sla_resolution_hours integer,
  sla_uptime_target numeric,
  sla_penalty_terms text,
  -- NDA
  nda_signed boolean NOT NULL DEFAULT false,
  confidentiality_period_months integer,
  governing_law text,
  -- approval
  approval_status text NOT NULL DEFAULT 'pending',
  approved_by uuid,
  approved_at timestamptz,
  rejection_reason text,
  -- signatures
  signed_by_name text,
  signed_by_title text,
  signature_data text,
  signed_at timestamptz,
  vendor_signatory_name text,
  vendor_signature_data text,
  vendor_signed_at timestamptz,
  document_path text,
  version integer NOT NULL DEFAULT 1,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.contract_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  version integer NOT NULL,
  change_summary text,
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contracts_end_date ON public.contracts(end_date);
CREATE INDEX IF NOT EXISTS idx_contract_versions_contract ON public.contract_versions(contract_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.contracts TO authenticated;
GRANT ALL ON public.contracts TO service_role;
GRANT SELECT, INSERT ON public.contract_versions TO authenticated;
GRANT ALL ON public.contract_versions TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.contract_number_seq TO authenticated, service_role;

ALTER TABLE public.contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contract_versions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "contracts_select_priv" ON public.contracts FOR SELECT TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR created_by = auth.uid());
CREATE POLICY "contracts_insert_priv" ON public.contracts FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "contracts_update_priv" ON public.contracts FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR created_by = auth.uid())
  WITH CHECK (public.is_admin_or_manager(auth.uid()) OR created_by = auth.uid());
CREATE POLICY "contracts_delete_admin" ON public.contracts FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "contract_versions_select_priv" ON public.contract_versions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.contracts c WHERE c.id = contract_id
    AND (public.is_admin_or_manager(auth.uid()) OR c.created_by = auth.uid())));
CREATE POLICY "contract_versions_insert_priv" ON public.contract_versions FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE TRIGGER contracts_set_created_by BEFORE INSERT ON public.contracts
  FOR EACH ROW EXECUTE FUNCTION public.set_created_by();
CREATE TRIGGER contracts_updated_at BEFORE UPDATE ON public.contracts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.contract_version_snapshot()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.contract_versions (contract_id, version, change_summary, snapshot, created_by)
    VALUES (NEW.id, NEW.version, 'Contract created', to_jsonb(NEW), NEW.created_by);
  ELSIF TG_OP = 'UPDATE' AND NEW.version IS DISTINCT FROM OLD.version THEN
    INSERT INTO public.contract_versions (contract_id, version, change_summary, snapshot, created_by)
    VALUES (NEW.id, NEW.version, COALESCE(NEW.notes, 'Contract revised'), to_jsonb(NEW), auth.uid());
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER contracts_version_snapshot AFTER INSERT OR UPDATE ON public.contracts
  FOR EACH ROW EXECUTE FUNCTION public.contract_version_snapshot();
