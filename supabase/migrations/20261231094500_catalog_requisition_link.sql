ALTER TABLE public.pr_line_items
  ADD COLUMN IF NOT EXISTS catalog_item_id uuid REFERENCES public.catalog_items(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_pr_line_items_catalog_item
  ON public.pr_line_items(catalog_item_id)
  WHERE catalog_item_id IS NOT NULL;
