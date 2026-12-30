
-- Allow submitter to update their approved onboarding record (limited fields enforced by trigger)
DROP POLICY IF EXISTS "Submitter can edit drafts; admins can edit any" ON public.vendor_onboarding_requests;

CREATE POLICY "Submitter edits own; admins edit any"
ON public.vendor_onboarding_requests
FOR UPDATE
USING (
  ((submitted_by = auth.uid()) AND (status = ANY (ARRAY['draft','rejected','approved']::text[])))
  OR has_role(auth.uid(), 'admin'::app_role)
)
WITH CHECK (
  ((submitted_by = auth.uid()) AND (status = ANY (ARRAY['draft','submitted','rejected','approved']::text[])))
  OR has_role(auth.uid(), 'admin'::app_role)
);

-- Trigger: prevent submitters from mutating protected fields; sync approved edits to linked vendor
CREATE OR REPLACE FUNCTION public.vendor_onboarding_portal_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  is_priv boolean := public.is_admin_or_manager(auth.uid());
BEGIN
  IF NOT is_priv AND OLD.submitted_by = auth.uid() THEN
    -- Lock privileged/workflow fields for non-admins
    NEW.status := OLD.status;
    NEW.reviewed_by := OLD.reviewed_by;
    NEW.reviewed_at := OLD.reviewed_at;
    NEW.rejection_reason := OLD.rejection_reason;
    NEW.created_vendor_id := OLD.created_vendor_id;
    NEW.submitted_by := OLD.submitted_by;
    NEW.submitted_at := OLD.submitted_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_vendor_onboarding_portal_guard ON public.vendor_onboarding_requests;
CREATE TRIGGER trg_vendor_onboarding_portal_guard
BEFORE UPDATE ON public.vendor_onboarding_requests
FOR EACH ROW EXECUTE FUNCTION public.vendor_onboarding_portal_guard();

-- AFTER trigger: propagate contact changes to linked vendor for approved records
CREATE OR REPLACE FUNCTION public.vendor_onboarding_sync_vendor()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'approved' AND NEW.created_vendor_id IS NOT NULL THEN
    UPDATE public.vendors
    SET
      vendor_name = NEW.vendor_name,
      contact_person = NEW.contact_person,
      contact_email = NEW.contact_email,
      contact_phone = NEW.contact_phone,
      address_line1 = NEW.address_line1,
      address_line2 = NEW.address_line2,
      city = NEW.city,
      state = NEW.state,
      country = NEW.country,
      zip_code = NEW.zip_code,
      updated_at = now()
    WHERE id = NEW.created_vendor_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_vendor_onboarding_sync_vendor ON public.vendor_onboarding_requests;
CREATE TRIGGER trg_vendor_onboarding_sync_vendor
AFTER UPDATE ON public.vendor_onboarding_requests
FOR EACH ROW EXECUTE FUNCTION public.vendor_onboarding_sync_vendor();
