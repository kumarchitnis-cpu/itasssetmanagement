
DROP POLICY "Authenticated users can insert deleted items" ON public.deleted_items;
CREATE POLICY "Users can insert their own deleted items"
  ON public.deleted_items FOR INSERT
  TO authenticated
  WITH CHECK (deleted_by = auth.uid());
