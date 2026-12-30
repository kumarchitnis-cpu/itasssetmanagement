
CREATE TABLE public.vendor_onboarding_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text NOT NULL UNIQUE,
  email text,
  vendor_name text,
  notes text,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  used_at timestamptz,
  created_request_id uuid REFERENCES public.vendor_onboarding_requests(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.vendor_onboarding_invites TO authenticated;
GRANT ALL ON public.vendor_onboarding_invites TO service_role;

ALTER TABLE public.vendor_onboarding_invites ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin/Manager manage invites"
  ON public.vendor_onboarding_invites FOR ALL
  TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE TRIGGER trg_vendor_onboarding_invites_updated
  BEFORE UPDATE ON public.vendor_onboarding_invites
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_vendor_onboarding_invites_token ON public.vendor_onboarding_invites(token);
