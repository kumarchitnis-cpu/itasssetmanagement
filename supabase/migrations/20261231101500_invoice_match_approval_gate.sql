CREATE OR REPLACE FUNCTION public.guard_invoice_approval_match()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_match_status text;
BEGIN
  IF NEW.approval_status <> 'approved' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.approval_status = 'approved' THEN
      RETURN NEW;
    END IF;
  END IF;

  IF NEW.duplicate_of_invoice_id IS NOT NULL THEN
    RAISE EXCEPTION 'Duplicate invoices cannot be approved';
  END IF;

  IF NEW.po_id IS NOT NULL THEN
    SELECT match_status INTO v_match_status
    FROM public.three_way_match
    WHERE po_id = NEW.po_id;

    IF v_match_status IS DISTINCT FROM 'Matched' THEN
      RAISE EXCEPTION 'Invoice approval blocked: purchase order match status is %',
        COALESCE(v_match_status, 'unavailable');
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_invoice_approval_match() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_invoice_approval_match ON public.invoices;
CREATE TRIGGER guard_invoice_approval_match
  BEFORE INSERT OR UPDATE OF approval_status, duplicate_of_invoice_id, po_id
  ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.guard_invoice_approval_match();
