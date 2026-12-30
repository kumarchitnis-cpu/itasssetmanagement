
-- 1) Extend rfqs
ALTER TABLE public.rfqs
  ADD COLUMN IF NOT EXISTS public_token TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS token_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_awarded BOOLEAN NOT NULL DEFAULT false;

-- 2) Extend rfq_vendors
ALTER TABLE public.rfq_vendors
  ADD COLUMN IF NOT EXISTS invite_token TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS token_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS invite_email TEXT,
  ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS submitted_by_name TEXT,
  ADD COLUMN IF NOT EXISTS submitted_by_email TEXT,
  ADD COLUMN IF NOT EXISTS technical_notes TEXT,
  ADD COLUMN IF NOT EXISTS commercial_terms TEXT,
  ADD COLUMN IF NOT EXISTS warranty_months INTEGER,
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 0;

-- 3) Extend rfq_line_items
ALTER TABLE public.rfq_line_items
  ADD COLUMN IF NOT EXISTS warranty_months INTEGER,
  ADD COLUMN IF NOT EXISTS specifications JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS quoted_unit_price NUMERIC,
  ADD COLUMN IF NOT EXISTS quoted_lead_time_days INTEGER,
  ADD COLUMN IF NOT EXISTS quote_notes TEXT;

-- 4) Quote version history
CREATE TABLE IF NOT EXISTS public.rfq_quote_versions (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  rfq_id UUID NOT NULL REFERENCES public.rfqs(id) ON DELETE CASCADE,
  rfq_vendor_id UUID NOT NULL REFERENCES public.rfq_vendors(id) ON DELETE CASCADE,
  vendor_id UUID,
  version INTEGER NOT NULL,
  snapshot JSONB NOT NULL,
  submitted_by_name TEXT,
  submitted_by_email TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT ON public.rfq_quote_versions TO authenticated;
GRANT ALL ON public.rfq_quote_versions TO service_role;

ALTER TABLE public.rfq_quote_versions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "rfq_quote_versions admin/manager read"
  ON public.rfq_quote_versions FOR SELECT TO authenticated
  USING (public.is_admin_or_manager(auth.uid()));

CREATE POLICY "rfq_quote_versions service write"
  ON public.rfq_quote_versions FOR INSERT TO service_role
  WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_rfq_quote_versions_vendor ON public.rfq_quote_versions(rfq_vendor_id, version DESC);
CREATE INDEX IF NOT EXISTS idx_rfq_vendors_invite_token ON public.rfq_vendors(invite_token);
