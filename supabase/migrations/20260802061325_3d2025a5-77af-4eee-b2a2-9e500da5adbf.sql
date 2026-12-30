-- ITEMS
CREATE TABLE public.inventory_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT,
  uom TEXT DEFAULT 'EA',
  barcode_value TEXT,
  qr_value TEXT,
  asset_tag_prefix TEXT,
  unit_cost NUMERIC DEFAULT 0,
  reorder_level NUMERIC DEFAULT 0,
  min_stock NUMERIC DEFAULT 0,
  max_stock NUMERIC,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inventory_items TO authenticated;
GRANT ALL ON public.inventory_items TO service_role;
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "inv_items_read" ON public.inventory_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "inv_items_write" ON public.inventory_items FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));
CREATE POLICY "inv_items_update" ON public.inventory_items FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));
CREATE POLICY "inv_items_delete" ON public.inventory_items FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- STOCK BY LOCATION
CREATE TABLE public.inventory_stock (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  item_description TEXT,
  warehouse_id UUID REFERENCES public.warehouses(id) ON DELETE SET NULL,
  location_id UUID REFERENCES public.warehouse_locations(id) ON DELETE SET NULL,
  qty_on_hand NUMERIC NOT NULL DEFAULT 0,
  qty_reserved NUMERIC NOT NULL DEFAULT 0,
  last_counted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX inventory_stock_unique_key
  ON public.inventory_stock (COALESCE(item_id::text, lower(coalesce(item_description,''))), COALESCE(warehouse_id::text,'none'), COALESCE(location_id::text,'none'));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inventory_stock TO authenticated;
GRANT ALL ON public.inventory_stock TO service_role;
ALTER TABLE public.inventory_stock ENABLE ROW LEVEL SECURITY;
CREATE POLICY "inv_stock_read" ON public.inventory_stock FOR SELECT TO authenticated USING (true);
CREATE POLICY "inv_stock_write" ON public.inventory_stock FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));
CREATE POLICY "inv_stock_update" ON public.inventory_stock FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));
CREATE POLICY "inv_stock_delete" ON public.inventory_stock FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- RESERVATIONS
CREATE TABLE public.inventory_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  item_description TEXT,
  warehouse_id UUID REFERENCES public.warehouses(id) ON DELETE SET NULL,
  location_id UUID REFERENCES public.warehouse_locations(id) ON DELETE SET NULL,
  quantity NUMERIC NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active',
  reference_type TEXT,
  reference_id UUID,
  reference_number TEXT,
  reason TEXT,
  expires_at TIMESTAMPTZ,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inventory_reservations TO authenticated;
GRANT ALL ON public.inventory_reservations TO service_role;
ALTER TABLE public.inventory_reservations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "inv_res_read" ON public.inventory_reservations FOR SELECT TO authenticated USING (true);
CREATE POLICY "inv_res_insert" ON public.inventory_reservations FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid() OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));
CREATE POLICY "inv_res_update" ON public.inventory_reservations FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));
CREATE POLICY "inv_res_delete" ON public.inventory_reservations FOR DELETE TO authenticated
  USING (created_by = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- updated_at triggers
CREATE TRIGGER trg_inv_items_updated BEFORE UPDATE ON public.inventory_items
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_inv_stock_updated BEFORE UPDATE ON public.inventory_stock
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_inv_res_updated BEFORE UPDATE ON public.inventory_reservations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- AUTO INVENTORY UPDATE FROM STOCK MOVEMENTS
CREATE OR REPLACE FUNCTION public.apply_stock_movement()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_delta NUMERIC;
  v_wh UUID;
  v_desc TEXT;
BEGIN
  v_desc := COALESCE(NEW.item_description, NEW.serial_number, 'Unspecified');
  v_delta := COALESCE(NEW.quantity, 0);
  IF lower(COALESCE(NEW.movement_type,'')) IN ('issue', 'issued', 'write-off', 'writeoff', 'scrap', 'return to vendor') THEN
    v_delta := -v_delta;
  END IF;

  SELECT w.id INTO v_wh FROM public.warehouses w
   WHERE NEW.location IS NOT NULL AND (w.name = NEW.location OR w.code = NEW.location)
   LIMIT 1;

  INSERT INTO public.inventory_stock (item_description, warehouse_id, qty_on_hand)
  VALUES (v_desc, v_wh, v_delta)
  ON CONFLICT (COALESCE(item_id::text, lower(coalesce(item_description,''))), COALESCE(warehouse_id::text,'none'), COALESCE(location_id::text,'none'))
  DO UPDATE SET qty_on_hand = public.inventory_stock.qty_on_hand + v_delta, updated_at = now();

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_apply_stock_movement
AFTER INSERT ON public.stock_movements
FOR EACH ROW EXECUTE FUNCTION public.apply_stock_movement();

-- KEEP RESERVED QTY IN SYNC
CREATE OR REPLACE FUNCTION public.sync_reserved_qty()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old NUMERIC := 0;
  v_new NUMERIC := 0;
  v_desc TEXT;
  v_item UUID;
  v_wh UUID;
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.status = 'active' THEN v_old := COALESCE(OLD.quantity,0); END IF;
  IF TG_OP <> 'DELETE' AND NEW.status = 'active' THEN v_new := COALESCE(NEW.quantity,0); END IF;

  IF TG_OP = 'DELETE' THEN
    v_desc := OLD.item_description; v_item := OLD.item_id; v_wh := OLD.warehouse_id;
  ELSE
    v_desc := NEW.item_description; v_item := NEW.item_id; v_wh := NEW.warehouse_id;
  END IF;

  IF v_new - v_old <> 0 THEN
    INSERT INTO public.inventory_stock (item_id, item_description, warehouse_id, qty_reserved)
    VALUES (v_item, COALESCE(v_desc,'Unspecified'), v_wh, v_new - v_old)
    ON CONFLICT (COALESCE(item_id::text, lower(coalesce(item_description,''))), COALESCE(warehouse_id::text,'none'), COALESCE(location_id::text,'none'))
    DO UPDATE SET qty_reserved = GREATEST(public.inventory_stock.qty_reserved + (v_new - v_old), 0), updated_at = now();
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_reserved_qty
AFTER INSERT OR UPDATE OR DELETE ON public.inventory_reservations
FOR EACH ROW EXECUTE FUNCTION public.sync_reserved_qty();