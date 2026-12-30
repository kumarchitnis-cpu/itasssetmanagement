-- Add write-off reason enum and update asset_write_off table
CREATE TYPE public.write_off_reason AS ENUM ('Employee Absconding', 'Laptop Theft', 'Misplaced', 'Unable to track or Missing');

ALTER TABLE public.asset_write_off 
ALTER COLUMN reason TYPE write_off_reason USING reason::write_off_reason;

-- Create employee_assets table
CREATE TABLE public.employee_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  emp_name VARCHAR(255) NOT NULL,
  emp_id VARCHAR(100) NOT NULL UNIQUE,
  designation VARCHAR(100),
  department VARCHAR(100),
  laptop_model VARCHAR(100),
  service_tag VARCHAR(100),
  ticket_no VARCHAR(100),
  doj DATE,
  remarks TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Enable RLS on employee_assets
ALTER TABLE public.employee_assets ENABLE ROW LEVEL SECURITY;

-- RLS policies for employee_assets
CREATE POLICY "Admins and managers can manage employee assets"
ON public.employee_assets
FOR ALL
USING (public.is_admin_or_manager(auth.uid()))
WITH CHECK (public.is_admin_or_manager(auth.uid()));

-- Add trigger for updated_at
CREATE TRIGGER update_employee_assets_updated_at
BEFORE UPDATE ON public.employee_assets
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Add invoice_file_url column to invoices table
ALTER TABLE public.invoices
ADD COLUMN invoice_file_url TEXT;

-- Create storage bucket for invoices
INSERT INTO storage.buckets (id, name, public) 
VALUES ('invoices', 'invoices', false)
ON CONFLICT (id) DO NOTHING;

-- Storage policies for invoices
CREATE POLICY "Admins and managers can view invoice files"
ON storage.objects
FOR SELECT
USING (
  bucket_id = 'invoices' 
  AND public.is_admin_or_manager(auth.uid())
);

CREATE POLICY "Admins and managers can upload invoice files"
ON storage.objects
FOR INSERT
WITH CHECK (
  bucket_id = 'invoices' 
  AND public.is_admin_or_manager(auth.uid())
);

CREATE POLICY "Admins and managers can update invoice files"
ON storage.objects
FOR UPDATE
USING (
  bucket_id = 'invoices' 
  AND public.is_admin_or_manager(auth.uid())
);

CREATE POLICY "Admins can delete invoice files"
ON storage.objects
FOR DELETE
USING (
  bucket_id = 'invoices' 
  AND public.has_role(auth.uid(), 'admin'::app_role)
);