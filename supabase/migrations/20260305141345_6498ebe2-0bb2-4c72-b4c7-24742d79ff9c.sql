
-- Create quotations table
CREATE TABLE public.quotations (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  vendor_name TEXT,
  quotation_number TEXT,
  quotation_date DATE,
  item_description TEXT,
  hsn TEXT,
  quantity NUMERIC,
  unit_price NUMERIC,
  total_amount NUMERIC,
  billing_address TEXT,
  shipping_address TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  quotation_file_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.quotations ENABLE ROW LEVEL SECURITY;

-- RLS policy
CREATE POLICY "Admins and managers can manage quotations"
  ON public.quotations
  FOR ALL
  USING (is_admin_or_manager(auth.uid()))
  WITH CHECK (is_admin_or_manager(auth.uid()));

-- Create storage bucket for quotations
INSERT INTO storage.buckets (id, name, public) VALUES ('quotations', 'quotations', false);

-- Storage RLS policies
CREATE POLICY "Admins and managers can upload quotations"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'quotations' AND is_admin_or_manager(auth.uid()));

CREATE POLICY "Admins and managers can view quotations"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'quotations' AND is_admin_or_manager(auth.uid()));

CREATE POLICY "Admins and managers can delete quotations"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'quotations' AND is_admin_or_manager(auth.uid()));
