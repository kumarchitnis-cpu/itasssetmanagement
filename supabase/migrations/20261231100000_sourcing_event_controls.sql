ALTER TABLE public.rfqs
  ADD COLUMN IF NOT EXISTS event_type text NOT NULL DEFAULT 'RFQ',
  ADD COLUMN IF NOT EXISTS current_round integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS sealed_bidding boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS award_justification text;

ALTER TABLE public.rfqs
  ADD CONSTRAINT rfqs_event_type_check CHECK (event_type IN ('RFI', 'RFP', 'RFQ')),
  ADD CONSTRAINT rfqs_current_round_check CHECK (current_round >= 1);

ALTER TABLE public.rfqs
  ADD CONSTRAINT rfqs_sealed_deadline_check CHECK (NOT sealed_bidding OR deadline IS NOT NULL);

ALTER TABLE public.rfq_vendors
  ADD COLUMN IF NOT EXISTS round_number integer NOT NULL DEFAULT 1;

ALTER TABLE public.rfq_quote_versions
  ADD COLUMN IF NOT EXISTS round_number integer NOT NULL DEFAULT 1;

ALTER TABLE public.rfq_vendors
  ADD CONSTRAINT rfq_vendors_round_number_check CHECK (round_number >= 1);

ALTER TABLE public.rfq_quote_versions
  ADD CONSTRAINT rfq_quote_versions_round_number_check CHECK (round_number >= 1);

CREATE OR REPLACE FUNCTION public.sourcing_event_is_open_for_review(_rfq_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.rfqs r
    WHERE r.id = _rfq_id
      AND (
        NOT r.sealed_bidding
        OR r.status IN ('Awarded', 'Cancelled')
        OR (r.deadline IS NOT NULL AND r.deadline < current_date)
      )
  );
$$;
REVOKE ALL ON FUNCTION public.sourcing_event_is_open_for_review(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sourcing_event_is_open_for_review(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_sourcing_event_award()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.current_round < OLD.current_round THEN
    RAISE EXCEPTION 'Sourcing rounds cannot move backwards';
  END IF;
  IF NEW.current_round > OLD.current_round THEN
    IF NEW.current_round <> OLD.current_round + 1 THEN
      RAISE EXCEPTION 'Sourcing rounds must advance one round at a time';
    END IF;
    IF OLD.sealed_bidding AND NOT public.sourcing_event_is_open_for_review(OLD.id) THEN
      RAISE EXCEPTION 'The current sealed round must close before a new round starts';
    END IF;
    IF NEW.status NOT IN ('Draft', 'Sent') THEN
      RAISE EXCEPTION 'A new sourcing round must be prepared or sent';
    END IF;
    IF NEW.sealed_bidding AND (NEW.deadline IS NULL OR NEW.deadline <= current_date) THEN
      RAISE EXCEPTION 'A new sealed round needs a future deadline';
    END IF;
  END IF;
  IF NOT OLD.sealed_bidding AND NEW.sealed_bidding AND EXISTS (
    SELECT 1 FROM public.rfq_vendors rv WHERE rv.rfq_id = OLD.id AND rv.submitted_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Sealed bidding cannot be enabled after supplier responses arrive';
  END IF;
  IF OLD.sealed_bidding AND OLD.deadline < current_date
    AND NEW.deadline > OLD.deadline AND NEW.current_round = OLD.current_round
    AND EXISTS (SELECT 1 FROM public.rfq_vendors rv WHERE rv.rfq_id = OLD.id AND rv.submitted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Extending a closed sealed round requires creating a new round';
  END IF;
  IF OLD.sealed_bidding AND NOT NEW.sealed_bidding AND OLD.deadline >= current_date THEN
    RAISE EXCEPTION 'A sealed event cannot be unsealed before its deadline';
  END IF;
  IF NEW.status = 'Awarded' AND OLD.status IS DISTINCT FROM 'Awarded' THEN
    IF NEW.event_type = 'RFI' THEN
      RAISE EXCEPTION 'An RFI cannot be awarded';
    END IF;
    IF NOT public.sourcing_event_is_open_for_review(NEW.id) THEN
      RAISE EXCEPTION 'Sealed responses cannot be awarded before the deadline';
    END IF;
    IF nullif(btrim(NEW.award_justification), '') IS NULL THEN
      RAISE EXCEPTION 'Award justification is required';
    END IF;
    IF NEW.awarded_vendor_id IS NULL OR NOT EXISTS (
      SELECT 1
      FROM public.rfq_vendors rv
      WHERE rv.rfq_id = NEW.id
        AND rv.vendor_id = NEW.awarded_vendor_id
        AND rv.round_number = NEW.current_round
        AND rv.submitted_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'An award requires a response from the selected vendor in the current round';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_sourcing_event_award ON public.rfqs;
CREATE TRIGGER guard_sourcing_event_award
  BEFORE UPDATE ON public.rfqs
  FOR EACH ROW EXECUTE FUNCTION public.guard_sourcing_event_award();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contract_obligations_contract_id_fkey'
      AND conrelid = 'public.contract_obligations'::regclass
  ) THEN
    ALTER TABLE public.contract_obligations
      ADD CONSTRAINT contract_obligations_contract_id_fkey
      FOREIGN KEY (contract_id) REFERENCES public.contracts(id) ON DELETE CASCADE;
  END IF;
END $$;

DROP POLICY IF EXISTS "scoped rfq vendor access" ON public.rfq_vendors;
CREATE POLICY "scoped rfq vendor read after unseal" ON public.rfq_vendors
  FOR SELECT TO authenticated
  USING (
    (public.is_admin_or_manager(auth.uid()) OR EXISTS (
      SELECT 1 FROM public.rfqs r WHERE r.id = rfq_vendors.rfq_id AND r.created_by = auth.uid()
    ))
    AND public.sourcing_event_is_open_for_review(rfq_id)
  );
CREATE POLICY "scoped rfq vendor insert" ON public.rfq_vendors
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rfqs r WHERE r.id = rfq_vendors.rfq_id AND r.created_by = auth.uid()
  ));
CREATE POLICY "scoped rfq vendor update" ON public.rfq_vendors
  FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rfqs r WHERE r.id = rfq_vendors.rfq_id AND r.created_by = auth.uid()
  ))
  WITH CHECK (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rfqs r WHERE r.id = rfq_vendors.rfq_id AND r.created_by = auth.uid()
  ));
CREATE POLICY "scoped rfq vendor delete" ON public.rfq_vendors
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rfqs r WHERE r.id = rfq_vendors.rfq_id AND r.created_by = auth.uid()
  ));

DROP POLICY IF EXISTS "scoped rfq line access" ON public.rfq_line_items;
CREATE POLICY "scoped rfq line read after unseal" ON public.rfq_line_items
  FOR SELECT TO authenticated
  USING (
    (public.is_admin_or_manager(auth.uid()) OR EXISTS (
      SELECT 1 FROM public.rfqs r WHERE r.id = rfq_line_items.rfq_id AND r.created_by = auth.uid()
    ))
    AND (vendor_id IS NULL OR public.sourcing_event_is_open_for_review(rfq_id))
  );
CREATE POLICY "scoped rfq line insert" ON public.rfq_line_items
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rfqs r WHERE r.id = rfq_line_items.rfq_id AND r.created_by = auth.uid()
  ));
CREATE POLICY "scoped rfq line update" ON public.rfq_line_items
  FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rfqs r WHERE r.id = rfq_line_items.rfq_id AND r.created_by = auth.uid()
  ))
  WITH CHECK (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rfqs r WHERE r.id = rfq_line_items.rfq_id AND r.created_by = auth.uid()
  ));
CREATE POLICY "scoped rfq line delete" ON public.rfq_line_items
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rfqs r WHERE r.id = rfq_line_items.rfq_id AND r.created_by = auth.uid()
  ));

DROP POLICY IF EXISTS "rfq_quote_versions admin/manager read" ON public.rfq_quote_versions;
CREATE POLICY "rfq quote history read after unseal" ON public.rfq_quote_versions
  FOR SELECT TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) AND public.sourcing_event_is_open_for_review(rfq_id));

-- Reverse-auction bids are a separate quote channel. Keep the live leaderboard
-- available only for explicitly open auctions; sealed events stay hidden from
-- both authenticated evaluators and anonymous invitees until review opens.
DROP POLICY IF EXISTS "rfq_bids_select_authenticated" ON public.rfq_bids;
CREATE POLICY "rfq bids authenticated read after unseal" ON public.rfq_bids
  FOR SELECT TO authenticated
  USING (
    public.sourcing_event_is_open_for_review(rfq_id)
    AND (
      public.is_admin_or_manager(auth.uid())
      OR EXISTS (SELECT 1 FROM public.rfqs r WHERE r.id = rfq_bids.rfq_id AND r.created_by = auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.rfq_vendors rv
        WHERE rv.id = rfq_bids.rfq_vendor_id
          AND rv.invite_email = (SELECT email FROM public.profiles WHERE id = auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "rfq_bids_select_public_token" ON public.rfq_bids;
CREATE POLICY "rfq bids public open auction read" ON public.rfq_bids
  FOR SELECT TO anon
  USING (EXISTS (
    SELECT 1 FROM public.rfqs r
    WHERE r.id = rfq_bids.rfq_id
      AND r.is_reverse_auction
      AND NOT r.sealed_bidding
      AND r.status NOT IN ('Awarded', 'Cancelled')
      AND (r.auction_end_at IS NULL OR r.auction_end_at > now())
  ));

DROP POLICY IF EXISTS "rfq_bids_insert_public" ON public.rfq_bids;
CREATE POLICY "rfq bids public open auction insert" ON public.rfq_bids
  FOR INSERT TO anon
  WITH CHECK (
    bid_token IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.rfq_vendors rv
      JOIN public.rfqs r ON r.id = rv.rfq_id
      WHERE rv.id = rfq_bids.rfq_vendor_id
        AND rv.rfq_id = rfq_bids.rfq_id
        AND rv.invite_token = rfq_bids.bid_token
        AND rv.token_expires_at > now()
        AND r.is_reverse_auction
        AND NOT r.sealed_bidding
        AND r.status NOT IN ('Awarded', 'Cancelled')
        AND (r.auction_start_at IS NULL OR r.auction_start_at <= now())
        AND (r.auction_end_at IS NULL OR r.auction_end_at > now())
    )
  );
