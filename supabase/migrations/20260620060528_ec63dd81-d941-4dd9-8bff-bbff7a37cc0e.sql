ALTER TABLE public.quotations
  ADD COLUMN IF NOT EXISTS vendor_contact_person TEXT,
  ADD COLUMN IF NOT EXISTS vendor_contact_email TEXT,
  ADD COLUMN IF NOT EXISTS vendor_contact_phone TEXT,
  ADD COLUMN IF NOT EXISTS vendor_address_line1 TEXT,
  ADD COLUMN IF NOT EXISTS vendor_address_line2 TEXT,
  ADD COLUMN IF NOT EXISTS vendor_city TEXT,
  ADD COLUMN IF NOT EXISTS vendor_state TEXT,
  ADD COLUMN IF NOT EXISTS vendor_country TEXT,
  ADD COLUMN IF NOT EXISTS vendor_zip_code TEXT;