-- 1. Warranty registrations
CREATE TABLE public.warranties (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  asset_id UUID REFERENCES public.assets(id) ON DELETE CASCADE,
  serial_number TEXT,
  make TEXT,
  model TEXT,
  vendor_id UUID REFERENCES public.vendors(id) ON DELETE SET NULL,
  amc_contract_id UUID REFERENCES public.amc_contracts(id) ON DELETE SET NULL,
  contract_id UUID REFERENCES public.contracts(id) ON DELETE SET NULL,
  warranty_type TEXT NOT NULL DEFAULT 'standard',
  provider TEXT,
  policy_number TEXT,
  coverage_level TEXT,
  support_level TEXT,
  start_date DATE,
  end_date DATE,
  cost NUMERIC DEFAULT 0,
  currency TEXT DEFAULT 'INR',
  source TEXT NOT NULL DEFAULT 'manual',
  status TEXT NOT NULL DEFAULT 'active',
  alert_days INTEGER NOT NULL DEFAULT 30,
  last_alert_sent_at TIMESTAMPTZ,
  notes TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_warranties_asset ON public.warranties(asset_id);
CREATE INDEX idx_warranties_end ON public.warranties(end_date);
CREATE UNIQUE INDEX idx_warranties_asset_standard
  ON public.warranties(asset_id, warranty_type)
  WHERE warranty_type = 'standard' AND asset_id IS NOT NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.warranties TO authenticated;
GRANT ALL ON public.warranties TO service_role;
ALTER TABLE public.warranties ENABLE ROW LEVEL SECURITY;

CREATE POLICY "warranties_select_auth" ON public.warranties
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "warranties_insert_mgr" ON public.warranties
  FOR INSERT TO authenticated WITH CHECK (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "warranties_update_mgr" ON public.warranties
  FOR UPDATE TO authenticated USING (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "warranties_delete_admin" ON public.warranties
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER trg_warranties_updated BEFORE UPDATE ON public.warranties
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_warranties_created_by BEFORE INSERT ON public.warranties
  FOR EACH ROW EXECUTE FUNCTION public.set_created_by();

-- 2. Warranty claims
CREATE SEQUENCE IF NOT EXISTS public.warranty_claim_seq START 1;

CREATE OR REPLACE FUNCTION public.generate_warranty_claim_number()
RETURNS TEXT LANGUAGE plpgsql SET search_path = public AS $$
DECLARE n bigint;
BEGIN
  n := nextval('public.warranty_claim_seq');
  RETURN 'WCL-' || to_char(now(), 'YYYY') || '-' || lpad(n::text, 6, '0');
END; $$;

CREATE TABLE public.warranty_claims (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  claim_number TEXT NOT NULL DEFAULT public.generate_warranty_claim_number(),
  warranty_id UUID REFERENCES public.warranties(id) ON DELETE SET NULL,
  asset_id UUID REFERENCES public.assets(id) ON DELETE SET NULL,
  vendor_id UUID REFERENCES public.vendors(id) ON DELETE SET NULL,
  claim_type TEXT NOT NULL DEFAULT 'repair',
  priority TEXT NOT NULL DEFAULT 'medium',
  issue_description TEXT,
  reported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'draft',
  vendor_reference TEXT,
  vendor_notes TEXT,
  resolution TEXT,
  resolved_at TIMESTAMPTZ,
  replacement_serial TEXT,
  cost_covered NUMERIC DEFAULT 0,
  cost_borne NUMERIC DEFAULT 0,
  attachments JSONB DEFAULT '[]'::jsonb,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX idx_warranty_claims_number ON public.warranty_claims(claim_number);
CREATE INDEX idx_warranty_claims_warranty ON public.warranty_claims(warranty_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.warranty_claims TO authenticated;
GRANT ALL ON public.warranty_claims TO service_role;
ALTER TABLE public.warranty_claims ENABLE ROW LEVEL SECURITY;

CREATE POLICY "wclaims_select_own_or_mgr" ON public.warranty_claims
  FOR SELECT TO authenticated
  USING (created_by = auth.uid() OR public.is_admin_or_manager(auth.uid()));
CREATE POLICY "wclaims_insert_auth" ON public.warranty_claims
  FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid() OR public.is_admin_or_manager(auth.uid()));
CREATE POLICY "wclaims_update_own_or_mgr" ON public.warranty_claims
  FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR public.is_admin_or_manager(auth.uid()));
CREATE POLICY "wclaims_delete_admin" ON public.warranty_claims
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER trg_wclaims_updated BEFORE UPDATE ON public.warranty_claims
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_wclaims_created_by BEFORE INSERT ON public.warranty_claims
  FOR EACH ROW EXECUTE FUNCTION public.set_created_by();

-- 3. Service history
CREATE TABLE public.warranty_service_history (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  warranty_id UUID REFERENCES public.warranties(id) ON DELETE CASCADE,
  claim_id UUID REFERENCES public.warranty_claims(id) ON DELETE SET NULL,
  asset_id UUID REFERENCES public.assets(id) ON DELETE CASCADE,
  vendor_id UUID REFERENCES public.vendors(id) ON DELETE SET NULL,
  service_date DATE NOT NULL DEFAULT CURRENT_DATE,
  service_type TEXT NOT NULL DEFAULT 'repair',
  engineer_name TEXT,
  description TEXT,
  parts_replaced TEXT,
  downtime_hours NUMERIC DEFAULT 0,
  cost NUMERIC DEFAULT 0,
  covered_under_warranty BOOLEAN NOT NULL DEFAULT true,
  next_service_due DATE,
  source TEXT NOT NULL DEFAULT 'internal',
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_wsh_asset ON public.warranty_service_history(asset_id);
CREATE INDEX idx_wsh_warranty ON public.warranty_service_history(warranty_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.warranty_service_history TO authenticated;
GRANT ALL ON public.warranty_service_history TO service_role;
ALTER TABLE public.warranty_service_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "wsh_select_auth" ON public.warranty_service_history
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "wsh_insert_mgr_or_own" ON public.warranty_service_history
  FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid() OR public.is_admin_or_manager(auth.uid()));
CREATE POLICY "wsh_update_mgr" ON public.warranty_service_history
  FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR public.is_admin_or_manager(auth.uid()));
CREATE POLICY "wsh_delete_admin" ON public.warranty_service_history
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER trg_wsh_updated BEFORE UPDATE ON public.warranty_service_history
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_wsh_created_by BEFORE INSERT ON public.warranty_service_history
  FOR EACH ROW EXECUTE FUNCTION public.set_created_by();

-- 4. Vendor warranty portal invites
CREATE TABLE public.warranty_portal_invites (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  token TEXT NOT NULL DEFAULT encode(gen_random_bytes(24), 'hex'),
  claim_id UUID REFERENCES public.warranty_claims(id) ON DELETE CASCADE,
  vendor_id UUID REFERENCES public.vendors(id) ON DELETE SET NULL,
  vendor_email TEXT,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '30 days'),
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX idx_wpi_token ON public.warranty_portal_invites(token);

GRANT SELECT, INSERT, UPDATE ON public.warranty_portal_invites TO authenticated;
GRANT ALL ON public.warranty_portal_invites TO service_role;
ALTER TABLE public.warranty_portal_invites ENABLE ROW LEVEL SECURITY;

CREATE POLICY "wpi_select_mgr" ON public.warranty_portal_invites
  FOR SELECT TO authenticated USING (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "wpi_insert_mgr" ON public.warranty_portal_invites
  FOR INSERT TO authenticated WITH CHECK (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "wpi_update_mgr" ON public.warranty_portal_invites
  FOR UPDATE TO authenticated USING (public.is_admin_or_manager(auth.uid()));

CREATE TRIGGER trg_wpi_updated BEFORE UPDATE ON public.warranty_portal_invites
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_wpi_created_by BEFORE INSERT ON public.warranty_portal_invites
  FOR EACH ROW EXECUTE FUNCTION public.set_created_by();

-- 5. Status maintenance + auto registration
CREATE OR REPLACE FUNCTION public.warranty_set_status()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d INTEGER;
BEGIN
  IF NEW.status <> 'void' AND NEW.end_date IS NOT NULL THEN
    d := NEW.end_date - CURRENT_DATE;
    IF d < 0 THEN NEW.status := 'expired';
    ELSIF d <= COALESCE(NEW.alert_days, 30) THEN NEW.status := 'expiring';
    ELSE NEW.status := 'active';
    END IF;
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER trg_warranties_status BEFORE INSERT OR UPDATE ON public.warranties
  FOR EACH ROW EXECUTE FUNCTION public.warranty_set_status();

CREATE OR REPLACE FUNCTION public.asset_auto_register_warranty()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.warranty_end IS NULL THEN RETURN NEW; END IF;

  INSERT INTO public.warranties (
    asset_id, serial_number, make, model, warranty_type, provider,
    support_level, start_date, end_date, source, created_by
  ) VALUES (
    NEW.id, NEW.serial_number, NEW.make, NEW.model, 'standard', NEW.make,
    NEW.support_level, NEW.warranty_start, NEW.warranty_end, 'auto', NEW.created_by
  )
  ON CONFLICT (asset_id, warranty_type) WHERE (warranty_type = 'standard' AND asset_id IS NOT NULL)
  DO UPDATE SET
    serial_number = EXCLUDED.serial_number,
    make = EXCLUDED.make,
    model = EXCLUDED.model,
    support_level = EXCLUDED.support_level,
    start_date = EXCLUDED.start_date,
    end_date = EXCLUDED.end_date,
    updated_at = now();
  RETURN NEW;
END; $$;

CREATE TRIGGER trg_assets_auto_warranty AFTER INSERT OR UPDATE OF warranty_start, warranty_end, support_level
  ON public.assets FOR EACH ROW EXECUTE FUNCTION public.asset_auto_register_warranty();

-- Backfill existing assets that already carry warranty dates
INSERT INTO public.warranties (asset_id, serial_number, make, model, warranty_type, provider, support_level, start_date, end_date, source, created_by)
SELECT a.id, a.serial_number, a.make, a.model, 'standard', a.make, a.support_level, a.warranty_start, a.warranty_end, 'auto', a.created_by
FROM public.assets a
WHERE a.warranty_end IS NOT NULL
ON CONFLICT DO NOTHING;
