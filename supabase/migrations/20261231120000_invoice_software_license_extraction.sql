ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS software_license_details JSONB NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.invoices.software_license_details IS
  'Software license line item details extracted from the invoice PDF; review before creating a license register entry.';
