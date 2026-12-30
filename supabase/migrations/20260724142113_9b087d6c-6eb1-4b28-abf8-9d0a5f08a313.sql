
CREATE TABLE public.vendor_onboarding_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_name TEXT NOT NULL,
  contact_person TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  address_line1 TEXT,
  address_line2 TEXT,
  city TEXT,
  state TEXT,
  country TEXT,
  zip_code TEXT,
  website TEXT,
  category TEXT,
  gst_number TEXT,
  pan_number TEXT,
  tax_id TEXT,
  bank_name TEXT,
  bank_account_number TEXT,
  bank_ifsc TEXT,
  bank_branch TEXT,
  certifications TEXT,
  documents JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  submitted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  submitted_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_vendor_id UUID REFERENCES public.vendors(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT vendor_onboarding_status_check CHECK (status IN ('draft','submitted','under_review','approved','rejected'))
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.vendor_onboarding_requests TO authenticated;
GRANT ALL ON public.vendor_onboarding_requests TO service_role;

ALTER TABLE public.vendor_onboarding_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own or managers/admins view all onboarding requests"
  ON public.vendor_onboarding_requests FOR SELECT
  TO authenticated
  USING (
    submitted_by = auth.uid()
    OR public.is_admin_or_manager(auth.uid())
  );

CREATE POLICY "Authenticated users can create onboarding requests"
  ON public.vendor_onboarding_requests FOR INSERT
  TO authenticated
  WITH CHECK (submitted_by = auth.uid() OR submitted_by IS NULL);

CREATE POLICY "Submitter can edit drafts; admins can edit any"
  ON public.vendor_onboarding_requests FOR UPDATE
  TO authenticated
  USING (
    (submitted_by = auth.uid() AND status IN ('draft','rejected'))
    OR public.has_role(auth.uid(), 'admin')
  )
  WITH CHECK (
    (submitted_by = auth.uid() AND status IN ('draft','submitted','rejected'))
    OR public.has_role(auth.uid(), 'admin')
  );

CREATE POLICY "Submitter can delete drafts; admins can delete any"
  ON public.vendor_onboarding_requests FOR DELETE
  TO authenticated
  USING (
    (submitted_by = auth.uid() AND status = 'draft')
    OR public.has_role(auth.uid(), 'admin')
  );

CREATE TRIGGER trg_vendor_onboarding_set_submitter
  BEFORE INSERT ON public.vendor_onboarding_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_created_by();

CREATE TRIGGER trg_vendor_onboarding_updated_at
  BEFORE UPDATE ON public.vendor_onboarding_requests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_vendor_onboarding_status ON public.vendor_onboarding_requests(status);
CREATE INDEX idx_vendor_onboarding_submitter ON public.vendor_onboarding_requests(submitted_by);
