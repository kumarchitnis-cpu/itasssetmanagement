
CREATE TABLE public.po_line_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  item_description text,
  hsn text,
  quantity numeric DEFAULT 0,
  unit_price numeric DEFAULT 0,
  amount numeric DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.po_line_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins and managers can manage po_line_items"
  ON public.po_line_items
  FOR ALL
  TO authenticated
  USING (is_admin_or_manager(auth.uid()))
  WITH CHECK (is_admin_or_manager(auth.uid()));
