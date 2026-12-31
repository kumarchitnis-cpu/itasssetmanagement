-- Configurable invoice matching tolerances, exception state, and payment holds.
CREATE TABLE IF NOT EXISTS public.invoice_matching_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  amount_tolerance numeric(18,2) NOT NULL DEFAULT 1,
  percentage_tolerance numeric(6,3) NOT NULL DEFAULT 0.5,
  quantity_tolerance numeric(12,4) NOT NULL DEFAULT 0,
  updated_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (amount_tolerance >= 0 AND percentage_tolerance >= 0 AND quantity_tolerance >= 0)
);
INSERT INTO public.invoice_matching_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.invoice_matching_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "authenticated read invoice match settings" ON public.invoice_matching_settings;
DROP POLICY IF EXISTS "admin update invoice match settings" ON public.invoice_matching_settings;
CREATE POLICY "authenticated read invoice match settings" ON public.invoice_matching_settings
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin update invoice match settings" ON public.invoice_matching_settings
  FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
GRANT SELECT, UPDATE ON public.invoice_matching_settings TO authenticated;
GRANT ALL ON public.invoice_matching_settings TO service_role;

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS match_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS payment_hold boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS match_exception_reason text,
  ADD COLUMN IF NOT EXISTS matched_at timestamptz;
ALTER TABLE public.invoices DROP CONSTRAINT IF EXISTS invoices_match_status_check;
ALTER TABLE public.invoices ADD CONSTRAINT invoices_match_status_check
  CHECK (match_status IN ('pending', 'Matched', 'Mismatch', 'No GRN', 'No Invoice', 'No PO'));

DROP VIEW IF EXISTS public.three_way_match;
CREATE VIEW public.three_way_match AS
WITH settings AS (
  SELECT amount_tolerance, percentage_tolerance, quantity_tolerance
  FROM public.invoice_matching_settings WHERE id = 1
), po_values AS (
  SELECT po.id AS po_id, po.po_number, po.vendor_id,
    COALESCE(SUM(CASE WHEN COALESCE(poli.amount, 0) > 0 THEN poli.amount
      ELSE COALESCE(poli.quantity * poli.unit_price, 0) END), 0) AS po_total,
    COALESCE(SUM(COALESCE(poli.quantity, 0)), 0) AS po_quantity
  FROM public.purchase_orders po
  LEFT JOIN public.po_line_items poli ON poli.po_id = po.id
  GROUP BY po.id, po.po_number, po.vendor_id
), grn_values AS (
  SELECT g.po_id,
    COALESCE(SUM(gli.accepted_qty * gli.unit_price), 0) AS grn_accepted_value,
    COALESCE(SUM(gli.accepted_qty), 0) AS grn_accepted_quantity
  FROM public.grn g
  JOIN public.grn_line_items gli ON gli.grn_id = g.id
  WHERE g.status IN ('Approved', 'Completed')
  GROUP BY g.po_id
), invoice_values AS (
  SELECT inv.po_id,
    COALESCE(SUM(inv.total_amount), 0) AS invoice_total,
    COALESCE(SUM(COALESCE(inv.taxable_amount,
      inv.total_amount - COALESCE(inv.cgst_amount, 0) - COALESCE(inv.sgst_amount, 0)
      - COALESCE(inv.igst_amount, 0) - COALESCE(inv.freight, 0)
      + COALESCE(inv.discount, 0) - COALESCE(inv.round_off, 0))), 0) AS invoice_match_value,
    COALESCE(SUM(COALESCE(inv.quantity, 0)), 0) AS invoice_quantity,
    COALESCE(SUM(COALESCE(inv.cgst_amount, inv.taxable_amount * COALESCE(inv.cgst_pct, 0) / 100, 0)
      + COALESCE(inv.sgst_amount, inv.taxable_amount * COALESCE(inv.sgst_pct, 0) / 100, 0)
      + COALESCE(inv.igst_amount, inv.taxable_amount * COALESCE(inv.igst_pct, 0) / 100, 0)), 0) AS invoice_tax_total,
    COALESCE(SUM(COALESCE(inv.freight, 0)), 0) AS invoice_freight_total,
    COALESCE(SUM(CASE WHEN inv.taxable_amount IS NOT NULL THEN abs(
      COALESCE(inv.total_amount, 0) - (inv.taxable_amount
        + COALESCE(inv.cgst_amount, inv.taxable_amount * COALESCE(inv.cgst_pct, 0) / 100, 0)
        + COALESCE(inv.sgst_amount, inv.taxable_amount * COALESCE(inv.sgst_pct, 0) / 100, 0)
        + COALESCE(inv.igst_amount, inv.taxable_amount * COALESCE(inv.igst_pct, 0) / 100, 0)
        + COALESCE(inv.freight, 0) - COALESCE(inv.discount, 0)
        + COALESCE(inv.round_off, 0) - COALESCE(inv.tds_amount, 0)))
    ) ELSE 0 END), 0) AS invoice_tax_variance,
    COUNT(*)::integer AS invoice_count,
    bool_or(inv.vendor_id IS NOT NULL AND po.vendor_id IS NOT NULL AND inv.vendor_id <> po.vendor_id)
      AS vendor_mismatch
  FROM public.invoices inv
  JOIN public.purchase_orders po ON po.id = inv.po_id
  WHERE inv.duplicate_of_invoice_id IS NULL
  GROUP BY inv.po_id, po.vendor_id
)
SELECT p.po_id, p.po_number, p.vendor_id,
  p.po_total, p.po_quantity,
  COALESCE(g.grn_accepted_value, 0) AS grn_accepted_value,
  COALESCE(g.grn_accepted_quantity, 0) AS grn_accepted_quantity,
  COALESCE(i.invoice_total, 0) AS invoice_total,
  COALESCE(i.invoice_match_value, 0) AS invoice_match_value,
  COALESCE(i.invoice_quantity, 0) AS invoice_quantity,
  COALESCE(i.invoice_tax_total, 0) AS invoice_tax_total,
  COALESCE(i.invoice_freight_total, 0) AS invoice_freight_total,
  COALESCE(i.invoice_tax_variance, 0) AS invoice_tax_variance,
  COALESCE(i.invoice_count, 0) AS invoice_count,
  COALESCE(i.vendor_mismatch, false) AS invoice_vendor_mismatch,
  COALESCE(s.amount_tolerance, 1) + COALESCE(g.grn_accepted_value, 0)
    * COALESCE(s.percentage_tolerance, 0.5) / 100 AS amount_tolerance,
  COALESCE(s.quantity_tolerance, 0) AS quantity_tolerance,
  CASE
    WHEN COALESCE(i.vendor_mismatch, false) THEN 'Mismatch'
    WHEN COALESCE(g.grn_accepted_quantity, 0) = 0 THEN 'No GRN'
    WHEN COALESCE(i.invoice_count, 0) = 0 THEN 'No Invoice'
    WHEN COALESCE(i.invoice_quantity, 0) > COALESCE(g.grn_accepted_quantity, 0) + COALESCE(s.quantity_tolerance, 0)
      OR COALESCE(i.invoice_match_value, 0) > COALESCE(g.grn_accepted_value, 0)
        + COALESCE(s.amount_tolerance, 1) + COALESCE(g.grn_accepted_value, 0) * COALESCE(s.percentage_tolerance, 0.5) / 100
      OR COALESCE(i.invoice_match_value, 0) > p.po_total
        + COALESCE(s.amount_tolerance, 1) + p.po_total * COALESCE(s.percentage_tolerance, 0.5) / 100
      OR COALESCE(i.invoice_tax_variance, 0) > COALESCE(s.amount_tolerance, 1)
      THEN 'Mismatch'
    ELSE 'Matched'
  END AS match_status
FROM po_values p
LEFT JOIN grn_values g ON g.po_id = p.po_id
LEFT JOIN invoice_values i ON i.po_id = p.po_id
CROSS JOIN settings s;
ALTER VIEW public.three_way_match SET (security_invoker = true);
GRANT SELECT ON public.three_way_match TO authenticated;

CREATE OR REPLACE FUNCTION public.refresh_po_invoice_match(_po_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF _po_id IS NULL THEN RETURN; END IF;
  UPDATE public.invoices inv
  SET match_status = COALESCE(m.match_status, 'No PO'),
      payment_hold = inv.approval_status <> 'approved' OR COALESCE(m.match_status, 'No PO') <> 'Matched',
      match_exception_reason = CASE
        WHEN COALESCE(m.match_status, 'No PO') = 'Matched' AND inv.approval_status <> 'approved' THEN 'Waiting for finance approval.'
        WHEN COALESCE(m.match_status, 'No PO') = 'Matched' THEN NULL
        WHEN m.invoice_vendor_mismatch THEN 'Invoice vendor does not match the purchase-order vendor.'
        WHEN COALESCE(m.match_status, 'No PO') = 'Mismatch' THEN 'Invoice value, quantity, or tax does not fit the configured PO/accepted-GRN tolerances.'
        WHEN COALESCE(m.match_status, 'No PO') = 'No GRN' THEN 'No approved goods receipt is available for this purchase order.'
        WHEN COALESCE(m.match_status, 'No PO') = 'No Invoice' THEN 'No invoice is recorded against this purchase order.'
        ELSE 'Invoice is not linked to a purchase order.'
      END,
      matched_at = CASE WHEN COALESCE(m.match_status, 'No PO') = 'Matched'
        THEN COALESCE(inv.matched_at, now()) ELSE NULL END
  FROM (
    SELECT match_status, invoice_vendor_mismatch
    FROM public.three_way_match
    WHERE po_id = _po_id
  ) m
  WHERE inv.po_id = _po_id
    AND (inv.match_status IS DISTINCT FROM COALESCE(m.match_status, 'No PO')
      OR inv.payment_hold IS DISTINCT FROM (inv.approval_status <> 'approved' OR COALESCE(m.match_status, 'No PO') <> 'Matched'));
END;
$$;
REVOKE ALL ON FUNCTION public.refresh_po_invoice_match(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_po_invoice_match(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.refresh_invoice_match_from_invoice()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.refresh_po_invoice_match(OLD.po_id);
    RETURN OLD;
  END IF;
  PERFORM public.refresh_po_invoice_match(NEW.po_id);
  IF TG_OP = 'UPDATE' THEN
    IF OLD.po_id IS DISTINCT FROM NEW.po_id THEN
      PERFORM public.refresh_po_invoice_match(OLD.po_id);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS refresh_invoice_match ON public.invoices;
CREATE TRIGGER refresh_invoice_match AFTER INSERT OR UPDATE OR DELETE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.refresh_invoice_match_from_invoice();

CREATE OR REPLACE FUNCTION public.refresh_invoice_match_from_grn()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _po_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN _po_id := OLD.po_id; ELSE _po_id := NEW.po_id; END IF;
  PERFORM public.refresh_po_invoice_match(_po_id);
  IF TG_OP = 'UPDATE' THEN
    IF OLD.po_id IS DISTINCT FROM NEW.po_id THEN
      PERFORM public.refresh_po_invoice_match(OLD.po_id);
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$;
DROP TRIGGER IF EXISTS refresh_invoice_match_from_grn ON public.grn;
CREATE TRIGGER refresh_invoice_match_from_grn AFTER INSERT OR UPDATE OR DELETE ON public.grn
  FOR EACH ROW EXECUTE FUNCTION public.refresh_invoice_match_from_grn();

CREATE OR REPLACE FUNCTION public.refresh_invoice_match_from_grn_line()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _grn_id uuid; _po_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN _grn_id := OLD.grn_id; ELSE _grn_id := NEW.grn_id; END IF;
  SELECT po_id INTO _po_id FROM public.grn WHERE id = _grn_id;
  PERFORM public.refresh_po_invoice_match(_po_id);
  IF TG_OP = 'UPDATE' THEN
    IF OLD.grn_id IS DISTINCT FROM NEW.grn_id THEN
      SELECT po_id INTO _po_id FROM public.grn WHERE id = OLD.grn_id;
      PERFORM public.refresh_po_invoice_match(_po_id);
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$;
DROP TRIGGER IF EXISTS refresh_invoice_match_from_grn_line ON public.grn_line_items;
CREATE TRIGGER refresh_invoice_match_from_grn_line AFTER INSERT OR UPDATE OR DELETE ON public.grn_line_items
  FOR EACH ROW EXECUTE FUNCTION public.refresh_invoice_match_from_grn_line();

CREATE OR REPLACE FUNCTION public.refresh_invoice_match_from_po_line()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.refresh_po_invoice_match(OLD.po_id);
    RETURN OLD;
  END IF;
  PERFORM public.refresh_po_invoice_match(NEW.po_id);
  IF TG_OP = 'UPDATE' THEN
    IF OLD.po_id IS DISTINCT FROM NEW.po_id THEN
      PERFORM public.refresh_po_invoice_match(OLD.po_id);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS refresh_invoice_match_from_po_line ON public.po_line_items;
CREATE TRIGGER refresh_invoice_match_from_po_line AFTER INSERT OR UPDATE OR DELETE ON public.po_line_items
  FOR EACH ROW EXECUTE FUNCTION public.refresh_invoice_match_from_po_line();

CREATE OR REPLACE FUNCTION public.refresh_invoice_match_from_purchase_order()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.refresh_po_invoice_match(NEW.id);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS refresh_invoice_match_from_purchase_order ON public.purchase_orders;
CREATE TRIGGER refresh_invoice_match_from_purchase_order
  AFTER UPDATE OF vendor_id ON public.purchase_orders
  FOR EACH ROW WHEN (OLD.vendor_id IS DISTINCT FROM NEW.vendor_id)
  EXECUTE FUNCTION public.refresh_invoice_match_from_purchase_order();

CREATE OR REPLACE FUNCTION public.guard_vendor_payment_invoice_match()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _invoice public.invoices%ROWTYPE; _already_paid numeric; _current_match_status text;
BEGIN
  IF NEW.invoice_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO _invoice FROM public.invoices WHERE id = NEW.invoice_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invoice not found'; END IF;
  IF _invoice.approval_status <> 'approved' THEN RAISE EXCEPTION 'Invoice must be finance-approved before payment'; END IF;
  SELECT match_status INTO _current_match_status
  FROM public.three_way_match WHERE po_id = _invoice.po_id;
  IF _invoice.payment_hold OR _invoice.match_status <> 'Matched' OR _current_match_status IS DISTINCT FROM 'Matched' THEN
    RAISE EXCEPTION 'Payment is on hold: %',
      COALESCE(_invoice.match_exception_reason, _current_match_status, _invoice.match_status);
  END IF;
  SELECT COALESCE(SUM(payment_amount), 0) INTO _already_paid
  FROM public.vendor_payments WHERE invoice_id = NEW.invoice_id AND id IS DISTINCT FROM NEW.id;
  IF _already_paid + NEW.payment_amount > COALESCE(_invoice.total_amount, 0) + 0.01 THEN
    RAISE EXCEPTION 'Payment exceeds remaining invoice balance of %', GREATEST(COALESCE(_invoice.total_amount, 0) - _already_paid, 0);
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_vendor_payment_invoice_match ON public.vendor_payments;
CREATE TRIGGER guard_vendor_payment_invoice_match
  BEFORE INSERT OR UPDATE OF invoice_id, payment_amount ON public.vendor_payments
  FOR EACH ROW EXECUTE FUNCTION public.guard_vendor_payment_invoice_match();

CREATE OR REPLACE FUNCTION public.refresh_all_invoice_matches_after_tolerance_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _po_id uuid;
BEGIN
  FOR _po_id IN SELECT DISTINCT po_id FROM public.invoices WHERE po_id IS NOT NULL LOOP
    PERFORM public.refresh_po_invoice_match(_po_id);
  END LOOP;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS refresh_invoice_matches_after_tolerance_change ON public.invoice_matching_settings;
CREATE TRIGGER refresh_invoice_matches_after_tolerance_change
  AFTER UPDATE ON public.invoice_matching_settings
  FOR EACH ROW EXECUTE FUNCTION public.refresh_all_invoice_matches_after_tolerance_change();

DO $$
DECLARE _po_id uuid;
BEGIN
  FOR _po_id IN SELECT DISTINCT po_id FROM public.invoices WHERE po_id IS NOT NULL LOOP
    PERFORM public.refresh_po_invoice_match(_po_id);
  END LOOP;
END $$;
