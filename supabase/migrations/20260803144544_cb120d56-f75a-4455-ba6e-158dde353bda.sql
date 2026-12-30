CREATE SEQUENCE IF NOT EXISTS public.shipment_number_seq;

CREATE OR REPLACE FUNCTION public.generate_shipment_number()
RETURNS text LANGUAGE plpgsql SET search_path = public AS $$
DECLARE n bigint;
BEGIN
  n := nextval('public.shipment_number_seq');
  RETURN 'SHP-' || to_char(now(), 'YYYY') || '-' || lpad(n::text, 6, '0');
END; $$;

CREATE TABLE public.shipments (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  shipment_number TEXT NOT NULL UNIQUE DEFAULT public.generate_shipment_number(),
  po_id UUID REFERENCES public.purchase_orders(id) ON DELETE SET NULL,
  vendor_id UUID REFERENCES public.vendors(id) ON DELETE SET NULL,
  grn_id UUID REFERENCES public.grn(id) ON DELETE SET NULL,
  courier_name TEXT,
  courier_code TEXT,
  tracking_number TEXT,
  tracking_url TEXT,
  status TEXT NOT NULL DEFAULT 'created',
  origin TEXT,
  destination TEXT,
  shipped_date DATE,
  eta_date DATE,
  delivered_at TIMESTAMPTZ,
  received_by TEXT,
  package_count INTEGER,
  weight_kg NUMERIC,
  freight_cost NUMERIC,
  currency TEXT DEFAULT 'INR',
  last_location TEXT,
  last_latitude NUMERIC,
  last_longitude NUMERIC,
  last_ping_at TIMESTAMPTZ,
  delivery_proof_path TEXT,
  delivery_signature_name TEXT,
  customs_reference TEXT,
  incoterms TEXT,
  hs_code TEXT,
  declared_value NUMERIC,
  duty_amount NUMERIC,
  customs_status TEXT,
  notes TEXT,
  created_by UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.shipment_events (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  shipment_id UUID NOT NULL REFERENCES public.shipments(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  description TEXT,
  location TEXT,
  latitude NUMERIC,
  longitude NUMERIC,
  event_time TIMESTAMPTZ NOT NULL DEFAULT now(),
  source TEXT DEFAULT 'manual',
  created_by UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.shipment_documents (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  shipment_id UUID NOT NULL REFERENCES public.shipments(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL DEFAULT 'other',
  file_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  notes TEXT,
  created_by UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_shipments_po ON public.shipments(po_id);
CREATE INDEX idx_shipments_status ON public.shipments(status);
CREATE INDEX idx_shipment_events_shipment ON public.shipment_events(shipment_id, event_time DESC);
CREATE INDEX idx_shipment_documents_shipment ON public.shipment_documents(shipment_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.shipments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shipment_events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shipment_documents TO authenticated;
GRANT ALL ON public.shipments TO service_role;
GRANT ALL ON public.shipment_events TO service_role;
GRANT ALL ON public.shipment_documents TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.shipment_number_seq TO authenticated, service_role;

ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "shipments_select" ON public.shipments FOR SELECT TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR created_by = auth.uid());
CREATE POLICY "shipments_insert" ON public.shipments FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager(auth.uid()) OR created_by = auth.uid());
CREATE POLICY "shipments_update" ON public.shipments FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR created_by = auth.uid())
  WITH CHECK (public.is_admin_or_manager(auth.uid()) OR created_by = auth.uid());
CREATE POLICY "shipments_delete" ON public.shipments FOR DELETE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()));

CREATE POLICY "shipment_events_select" ON public.shipment_events FOR SELECT TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.shipments s WHERE s.id = shipment_id AND s.created_by = auth.uid()));
CREATE POLICY "shipment_events_insert" ON public.shipment_events FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.shipments s WHERE s.id = shipment_id AND s.created_by = auth.uid()));
CREATE POLICY "shipment_events_update" ON public.shipment_events FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "shipment_events_delete" ON public.shipment_events FOR DELETE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()));

CREATE POLICY "shipment_documents_select" ON public.shipment_documents FOR SELECT TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR created_by = auth.uid());
CREATE POLICY "shipment_documents_insert" ON public.shipment_documents FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager(auth.uid()) OR created_by = auth.uid());
CREATE POLICY "shipment_documents_update" ON public.shipment_documents FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "shipment_documents_delete" ON public.shipment_documents FOR DELETE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()));

CREATE TRIGGER trg_shipments_updated BEFORE UPDATE ON public.shipments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_shipment_events_updated BEFORE UPDATE ON public.shipment_events
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_shipment_documents_updated BEFORE UPDATE ON public.shipment_documents
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_shipments_created_by BEFORE INSERT ON public.shipments
  FOR EACH ROW EXECUTE FUNCTION public.set_created_by();
CREATE TRIGGER trg_shipment_events_created_by BEFORE INSERT ON public.shipment_events
  FOR EACH ROW EXECUTE FUNCTION public.set_created_by();
CREATE TRIGGER trg_shipment_documents_created_by BEFORE INSERT ON public.shipment_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_created_by();

CREATE POLICY "shipment_docs_read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'shipment-docs');
CREATE POLICY "shipment_docs_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'shipment-docs');
CREATE POLICY "shipment_docs_delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'shipment-docs' AND public.has_role(auth.uid(), 'admin'));