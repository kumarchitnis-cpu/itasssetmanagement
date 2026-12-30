
ALTER TABLE public.cycle_counts
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS approval_notes TEXT,
  ADD COLUMN IF NOT EXISTS posted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_by UUID;

CREATE TABLE IF NOT EXISTS public.cycle_count_items (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  count_id UUID NOT NULL REFERENCES public.cycle_counts(id) ON DELETE CASCADE,
  item_id UUID REFERENCES public.inventory_items(id) ON DELETE SET NULL,
  stock_id UUID REFERENCES public.inventory_stock(id) ON DELETE SET NULL,
  item_description TEXT,
  sku TEXT,
  warehouse_id UUID REFERENCES public.warehouses(id) ON DELETE SET NULL,
  system_qty NUMERIC NOT NULL DEFAULT 0,
  counted_qty NUMERIC,
  variance NUMERIC GENERATED ALWAYS AS (COALESCE(counted_qty,0) - COALESCE(system_qty,0)) STORED,
  unit_cost NUMERIC DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  notes TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.cycle_count_items TO authenticated;
GRANT ALL ON public.cycle_count_items TO service_role;
ALTER TABLE public.cycle_count_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cci_select" ON public.cycle_count_items FOR SELECT TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR created_by = auth.uid());
CREATE POLICY "cci_insert" ON public.cycle_count_items FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager(auth.uid()) OR created_by = auth.uid());
CREATE POLICY "cci_update" ON public.cycle_count_items FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR created_by = auth.uid());
CREATE POLICY "cci_delete" ON public.cycle_count_items FOR DELETE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()));

CREATE TRIGGER cci_set_created_by BEFORE INSERT ON public.cycle_count_items
  FOR EACH ROW EXECUTE FUNCTION public.set_created_by();
CREATE TRIGGER cci_updated_at BEFORE UPDATE ON public.cycle_count_items
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE IF NOT EXISTS public.label_templates (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  code_type TEXT NOT NULL DEFAULT 'both',
  width_mm NUMERIC NOT NULL DEFAULT 62,
  height_mm NUMERIC NOT NULL DEFAULT 32,
  font_size_pt NUMERIC NOT NULL DEFAULT 8,
  columns_per_row INTEGER NOT NULL DEFAULT 3,
  fields JSONB NOT NULL DEFAULT '["asset_tag","name","sku"]'::jsonb,
  tag_prefix TEXT,
  warehouse_id UUID REFERENCES public.warehouses(id) ON DELETE SET NULL,
  asset_type TEXT,
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.label_templates TO authenticated;
GRANT ALL ON public.label_templates TO service_role;
ALTER TABLE public.label_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "lt_select" ON public.label_templates FOR SELECT TO authenticated USING (true);
CREATE POLICY "lt_insert" ON public.label_templates FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "lt_update" ON public.label_templates FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "lt_delete" ON public.label_templates FOR DELETE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()));

CREATE TRIGGER lt_set_created_by BEFORE INSERT ON public.label_templates
  FOR EACH ROW EXECUTE FUNCTION public.set_created_by();
CREATE TRIGGER lt_updated_at BEFORE UPDATE ON public.label_templates
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
