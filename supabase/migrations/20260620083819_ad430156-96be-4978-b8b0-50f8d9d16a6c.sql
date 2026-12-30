
-- Auto-interlink invoices to purchase_orders by matching po_number_text <-> po_number.
-- Runs in two places:
--   1) BEFORE INSERT/UPDATE on invoices: when po_id is null and po_number_text is provided,
--      look up the matching PO (case/whitespace insensitive) and set po_id.
--   2) AFTER INSERT/UPDATE on purchase_orders: link any invoices whose po_number_text matches
--      this PO and whose po_id is still null.

CREATE OR REPLACE FUNCTION public.invoice_autolink_po()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  matched_id uuid;
BEGIN
  IF NEW.po_id IS NULL AND NEW.po_number_text IS NOT NULL AND btrim(NEW.po_number_text) <> '' THEN
    SELECT id INTO matched_id
    FROM public.purchase_orders
    WHERE upper(btrim(po_number)) = upper(btrim(NEW.po_number_text))
    LIMIT 1;
    IF matched_id IS NOT NULL THEN
      NEW.po_id := matched_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_invoice_autolink_po ON public.invoices;
CREATE TRIGGER trg_invoice_autolink_po
BEFORE INSERT OR UPDATE OF po_number_text, po_id ON public.invoices
FOR EACH ROW EXECUTE FUNCTION public.invoice_autolink_po();

CREATE OR REPLACE FUNCTION public.po_autolink_invoices()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.invoices
  SET po_id = NEW.id
  WHERE po_id IS NULL
    AND po_number_text IS NOT NULL
    AND upper(btrim(po_number_text)) = upper(btrim(NEW.po_number));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_po_autolink_invoices ON public.purchase_orders;
CREATE TRIGGER trg_po_autolink_invoices
AFTER INSERT OR UPDATE OF po_number ON public.purchase_orders
FOR EACH ROW EXECUTE FUNCTION public.po_autolink_invoices();

-- Backfill existing unlinked invoices
UPDATE public.invoices i
SET po_id = p.id
FROM public.purchase_orders p
WHERE i.po_id IS NULL
  AND i.po_number_text IS NOT NULL
  AND upper(btrim(i.po_number_text)) = upper(btrim(p.po_number));
