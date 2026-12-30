
CREATE OR REPLACE FUNCTION public.vendor_onboarding_notify_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _title text;
  _message text;
  _priority text := 'normal';
  _type text := 'vendor_onboarding';
  _link text := '/vendor-portal';
  _status text := NEW.status;
BEGIN
  IF NEW.submitted_by IS NULL THEN
    RETURN NEW;
  END IF;

  -- On INSERT: notify only if submitted
  IF TG_OP = 'INSERT' THEN
    IF _status IN ('submitted', 'pending', 'under_review') THEN
      _title := 'Onboarding request submitted';
      _message := 'Your vendor onboarding request "' || COALESCE(NEW.vendor_name, '') || '" has been submitted for review.';
    ELSE
      RETURN NEW;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
      RETURN NEW;
    END IF;
    IF _status = 'under_review' THEN
      _title := 'Onboarding request under review';
      _message := 'Your vendor onboarding request "' || COALESCE(NEW.vendor_name, '') || '" is now under review.';
    ELSIF _status = 'approved' THEN
      _title := 'Onboarding request approved';
      _message := 'Your vendor onboarding request "' || COALESCE(NEW.vendor_name, '') || '" has been approved.';
      _priority := 'high';
    ELSIF _status = 'rejected' THEN
      _title := 'Onboarding request rejected';
      _message := 'Your vendor onboarding request "' || COALESCE(NEW.vendor_name, '') || '" was rejected.' ||
                  CASE WHEN NEW.rejection_reason IS NOT NULL AND btrim(NEW.rejection_reason) <> '' 
                       THEN ' Reason: ' || NEW.rejection_reason ELSE '' END;
      _priority := 'high';
    ELSIF _status IN ('submitted', 'pending') THEN
      _title := 'Onboarding request submitted';
      _message := 'Your vendor onboarding request "' || COALESCE(NEW.vendor_name, '') || '" has been submitted for review.';
    ELSE
      RETURN NEW;
    END IF;
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications (user_id, type, priority, title, message, link, entity_type, entity_id, is_read)
  VALUES (NEW.submitted_by, _type, _priority, _title, _message, _link, 'vendor_onboarding_request', NEW.id, false);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_vendor_onboarding_notify_status_ins ON public.vendor_onboarding_requests;
DROP TRIGGER IF EXISTS trg_vendor_onboarding_notify_status_upd ON public.vendor_onboarding_requests;

CREATE TRIGGER trg_vendor_onboarding_notify_status_ins
AFTER INSERT ON public.vendor_onboarding_requests
FOR EACH ROW EXECUTE FUNCTION public.vendor_onboarding_notify_status();

CREATE TRIGGER trg_vendor_onboarding_notify_status_upd
AFTER UPDATE OF status ON public.vendor_onboarding_requests
FOR EACH ROW EXECUTE FUNCTION public.vendor_onboarding_notify_status();

REVOKE EXECUTE ON FUNCTION public.vendor_onboarding_notify_status() FROM PUBLIC, anon, authenticated;
