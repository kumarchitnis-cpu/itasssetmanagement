-- Replace any accumulated permissive policies on the four procurement tables.
-- PostgreSQL ORs permissive policies together, so tightening only one named policy
-- can leave an older broad policy active.
DO $$
DECLARE p record;
BEGIN
  FOR p IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('pr_line_items', 'rfq_vendors', 'rfq_line_items', 'approvals')
  LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
  END LOOP;
END $$;

CREATE POLICY "scoped requisition line access" ON public.pr_line_items
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.purchase_requisitions pr
    WHERE pr.id = pr_line_items.pr_id AND pr.requester_id = auth.uid()
  ))
  WITH CHECK (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.purchase_requisitions pr
    WHERE pr.id = pr_line_items.pr_id AND pr.requester_id = auth.uid()
  ));

CREATE POLICY "scoped rfq vendor access" ON public.rfq_vendors
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rfqs r WHERE r.id = rfq_vendors.rfq_id AND r.created_by = auth.uid()
  ))
  WITH CHECK (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rfqs r WHERE r.id = rfq_vendors.rfq_id AND r.created_by = auth.uid()
  ));

CREATE POLICY "scoped rfq line access" ON public.rfq_line_items
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rfqs r WHERE r.id = rfq_line_items.rfq_id AND r.created_by = auth.uid()
  ))
  WITH CHECK (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rfqs r WHERE r.id = rfq_line_items.rfq_id AND r.created_by = auth.uid()
  ));

CREATE POLICY "scoped approval read" ON public.approvals
  FOR SELECT TO authenticated
  USING (approver_id = auth.uid() OR public.is_admin_or_manager(auth.uid()));
CREATE POLICY "assigned approver insert" ON public.approvals
  FOR INSERT TO authenticated
  WITH CHECK (
    approver_id = auth.uid()
    AND (entity_type <> 'purchase_requisition' OR public.can_approve_pr(entity_id, step_order))
  );
CREATE POLICY "assigned approver update" ON public.approvals
  FOR UPDATE TO authenticated
  USING (approver_id = auth.uid() OR public.is_admin_or_manager(auth.uid()))
  WITH CHECK (approver_id = auth.uid() OR public.is_admin_or_manager(auth.uid()));
CREATE POLICY "admin delete approvals" ON public.approvals
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Calculate the full PO / accepted GRN / invoice comparison once per PO. Values
-- are aggregated independently to avoid row multiplication across line items.
DROP VIEW IF EXISTS public.three_way_match;
CREATE VIEW public.three_way_match AS
WITH po_values AS (
  SELECT po.id AS po_id, po.po_number, po.vendor_id,
    COALESCE(SUM(CASE
      WHEN COALESCE(poli.amount, 0) > 0 THEN poli.amount
      ELSE COALESCE(poli.quantity * poli.unit_price, 0)
    END), 0) AS po_total,
    COALESCE(SUM(COALESCE(poli.quantity, 0)), 0) AS po_quantity
  FROM public.purchase_orders po
  LEFT JOIN public.po_line_items poli ON poli.po_id = po.id
  GROUP BY po.id, po.po_number, po.vendor_id
), grn_values AS (
  SELECT g.po_id,
    COALESCE(SUM(gli.accepted_qty * gli.unit_price * (1 + COALESCE(gli.tax_pct, 0) / 100)), 0) AS grn_accepted_value,
    COALESCE(SUM(gli.accepted_qty), 0) AS grn_accepted_quantity
  FROM public.grn g
  JOIN public.grn_line_items gli ON gli.grn_id = g.id
  WHERE g.status IN ('Approved', 'Completed')
  GROUP BY g.po_id
), invoice_values AS (
  SELECT inv.po_id,
    COALESCE(SUM(inv.total_amount), 0) AS invoice_total,
    COALESCE(SUM(inv.quantity), 0) AS invoice_quantity,
    COUNT(*)::integer AS invoice_count
  FROM public.invoices inv
  GROUP BY inv.po_id
)
SELECT p.po_id, p.po_number, p.vendor_id,
  p.po_total, p.po_quantity,
  COALESCE(g.grn_accepted_value, 0) AS grn_accepted_value,
  COALESCE(g.grn_accepted_quantity, 0) AS grn_accepted_quantity,
  COALESCE(i.invoice_total, 0) AS invoice_total,
  COALESCE(i.invoice_quantity, 0) AS invoice_quantity,
  COALESCE(i.invoice_count, 0) AS invoice_count,
  CASE
    WHEN COALESCE(g.grn_accepted_quantity, 0) = 0 THEN 'No GRN'
    WHEN COALESCE(i.invoice_count, 0) = 0 THEN 'No Invoice'
    WHEN abs(p.po_total - g.grn_accepted_value) <= 0.01
      AND abs(g.grn_accepted_value - i.invoice_total) <= 0.01
      AND abs(p.po_quantity - g.grn_accepted_quantity) <= 0.0001
      AND (COALESCE(i.invoice_quantity, 0) = 0 OR abs(g.grn_accepted_quantity - i.invoice_quantity) <= 0.0001)
      THEN 'Matched'
    ELSE 'Mismatch'
  END AS match_status
FROM po_values p
LEFT JOIN grn_values g ON g.po_id = p.po_id
LEFT JOIN invoice_values i ON i.po_id = p.po_id;

ALTER VIEW public.three_way_match SET (security_invoker = true);
GRANT SELECT ON public.three_way_match TO authenticated;
