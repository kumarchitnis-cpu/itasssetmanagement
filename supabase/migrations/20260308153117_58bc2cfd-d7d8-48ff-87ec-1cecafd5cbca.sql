
CREATE TABLE public.deleted_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  record_data JSONB NOT NULL,
  deleted_by UUID REFERENCES auth.users(id),
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.deleted_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view deleted items"
  ON public.deleted_items FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Authenticated users can insert deleted items"
  ON public.deleted_items FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Admins and managers can permanently delete"
  ON public.deleted_items FOR DELETE
  TO authenticated
  USING (public.is_admin_or_manager(auth.uid()));
