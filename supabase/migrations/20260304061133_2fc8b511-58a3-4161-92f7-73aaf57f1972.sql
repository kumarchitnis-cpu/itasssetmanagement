
ALTER TABLE public.invoices
  ADD COLUMN vendor_name text,
  ADD COLUMN item_description text,
  ADD COLUMN hsn text,
  ADD COLUMN quantity numeric,
  ADD COLUMN unit_price numeric,
  ADD COLUMN total_amount numeric,
  ADD COLUMN bank_name text,
  ADD COLUMN bank_account_number text,
  ADD COLUMN bank_ifsc text,
  ADD COLUMN bank_branch text;
