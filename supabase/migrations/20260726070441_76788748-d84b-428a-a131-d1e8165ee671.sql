
-- PO extensions
ALTER TABLE public.purchase_orders
  ADD COLUMN IF NOT EXISTS po_type text NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS parent_po_id uuid REFERENCES public.purchase_orders(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS revision_no integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS revision_of_po_id uuid REFERENCES public.purchase_orders(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS valid_from date,
  ADD COLUMN IF NOT EXISTS valid_to date,
  ADD COLUMN IF NOT EXISTS contract_value numeric,
  ADD COLUMN IF NOT EXISTS consumed_value numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS recurrence_interval text,
  ADD COLUMN IF NOT EXISTS next_recurrence_date date,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid,
  ADD COLUMN IF NOT EXISTS cancelled_reason text,
  ADD COLUMN IF NOT EXISTS revision_notes text,
  ADD COLUMN IF NOT EXISTS signed_by uuid,
  ADD COLUMN IF NOT EXISTS signed_at timestamptz,
  ADD COLUMN IF NOT EXISTS signature_hash text,
  ADD COLUMN IF NOT EXISTS signature_name text;

-- PO number sequence + helper
CREATE SEQUENCE IF NOT EXISTS public.po_number_seq START 1;

CREATE OR REPLACE FUNCTION public.generate_po_number()
RETURNS text
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE n bigint;
BEGIN
  n := nextval('public.po_number_seq');
  RETURN 'PO-' || to_char(now(), 'YYYY') || '-' || lpad(n::text, 6, '0');
END;
$fn$;

-- PO revisions
CREATE TABLE IF NOT EXISTS public.po_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  revision_no integer NOT NULL,
  snapshot jsonb NOT NULL,
  notes text,
  revised_by uuid,
  revised_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.po_revisions TO authenticated;
GRANT ALL ON public.po_revisions TO service_role;
ALTER TABLE public.po_revisions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "po_revisions_select" ON public.po_revisions
  FOR SELECT TO authenticated
  USING (
    public.is_admin_or_manager(auth.uid())
    OR EXISTS (SELECT 1 FROM public.purchase_orders p WHERE p.id = po_revisions.po_id AND p.created_by = auth.uid())
  );

CREATE POLICY "po_revisions_insert" ON public.po_revisions
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin_or_manager(auth.uid())
    OR EXISTS (SELECT 1 FROM public.purchase_orders p WHERE p.id = po_revisions.po_id AND p.created_by = auth.uid())
  );

CREATE INDEX IF NOT EXISTS idx_po_revisions_po ON public.po_revisions(po_id, revision_no DESC);

-- RFQ reverse auction
ALTER TABLE public.rfqs
  ADD COLUMN IF NOT EXISTS is_reverse_auction boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS auction_start_at timestamptz,
  ADD COLUMN IF NOT EXISTS auction_end_at timestamptz,
  ADD COLUMN IF NOT EXISTS min_decrement numeric;

CREATE TABLE IF NOT EXISTS public.rfq_bids (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rfq_id uuid NOT NULL REFERENCES public.rfqs(id) ON DELETE CASCADE,
  rfq_vendor_id uuid REFERENCES public.rfq_vendors(id) ON DELETE SET NULL,
  vendor_id uuid,
  bid_amount numeric NOT NULL,
  bidder_name text,
  bidder_email text,
  is_leading boolean NOT NULL DEFAULT false,
  bid_token text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.rfq_bids TO authenticated;
GRANT SELECT, INSERT ON public.rfq_bids TO anon;
GRANT ALL ON public.rfq_bids TO service_role;
ALTER TABLE public.rfq_bids ENABLE ROW LEVEL SECURITY;

CREATE POLICY "rfq_bids_select_authenticated" ON public.rfq_bids
  FOR SELECT TO authenticated
  USING (
    public.is_admin_or_manager(auth.uid())
    OR EXISTS (SELECT 1 FROM public.rfqs r WHERE r.id = rfq_bids.rfq_id AND r.created_by = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.rfq_vendors rv
      WHERE rv.id = rfq_bids.rfq_vendor_id AND rv.invite_email = (SELECT email FROM public.profiles WHERE id = auth.uid())
    )
  );

-- Public bid select via valid invite token (anon allowed to see leaderboard on their auction page)
CREATE POLICY "rfq_bids_select_public_token" ON public.rfq_bids
  FOR SELECT TO anon
  USING (
    EXISTS (
      SELECT 1 FROM public.rfq_vendors rv
      JOIN public.rfqs r ON r.id = rv.rfq_id
      WHERE rv.rfq_id = rfq_bids.rfq_id
        AND rv.token_expires_at IS NOT NULL
        AND rv.token_expires_at > now()
    )
  );

-- Insert allowed for anon if a matching valid rfq_vendor invite token exists (bid_token = rv.invite_token)
CREATE POLICY "rfq_bids_insert_public" ON public.rfq_bids
  FOR INSERT TO anon
  WITH CHECK (
    bid_token IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.rfq_vendors rv
      WHERE rv.id = rfq_bids.rfq_vendor_id
        AND rv.rfq_id = rfq_bids.rfq_id
        AND rv.invite_token = rfq_bids.bid_token
        AND rv.token_expires_at > now()
    )
  );

CREATE POLICY "rfq_bids_insert_authenticated" ON public.rfq_bids
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin_or_manager(auth.uid())
    OR EXISTS (SELECT 1 FROM public.rfqs r WHERE r.id = rfq_bids.rfq_id AND r.created_by = auth.uid())
  );

CREATE INDEX IF NOT EXISTS idx_rfq_bids_rfq_time ON public.rfq_bids(rfq_id, created_at DESC);

-- Realtime for rfq_bids
ALTER TABLE public.rfq_bids REPLICA IDENTITY FULL;
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname='public' AND tablename='rfq_bids'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.rfq_bids';
  END IF;
END $$;
