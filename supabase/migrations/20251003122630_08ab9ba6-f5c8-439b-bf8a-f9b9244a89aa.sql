-- Drop all existing dangerous public policies
DROP POLICY IF EXISTS "Allow all operations on vendors" ON public.vendors;
DROP POLICY IF EXISTS "Allow all operations on purchase_orders" ON public.purchase_orders;
DROP POLICY IF EXISTS "Allow all operations on invoices" ON public.invoices;
DROP POLICY IF EXISTS "Allow all operations on assets" ON public.assets;
DROP POLICY IF EXISTS "Allow all operations on grn" ON public.grn;
DROP POLICY IF EXISTS "Allow all operations on prn" ON public.prn;
DROP POLICY IF EXISTS "Allow all operations on vendor_payments" ON public.vendor_payments;
DROP POLICY IF EXISTS "Allow all operations on asset_write_off" ON public.asset_write_off;

-- Create secure RLS policies requiring authentication for all tables

-- Vendors table
CREATE POLICY "Authenticated users can manage vendors"
ON public.vendors
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- Purchase Orders table
CREATE POLICY "Authenticated users can manage purchase orders"
ON public.purchase_orders
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- Invoices table
CREATE POLICY "Authenticated users can manage invoices"
ON public.invoices
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- Assets table
CREATE POLICY "Authenticated users can manage assets"
ON public.assets
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- GRN table
CREATE POLICY "Authenticated users can manage grn"
ON public.grn
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- PRN table
CREATE POLICY "Authenticated users can manage prn"
ON public.prn
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- Vendor Payments table
CREATE POLICY "Authenticated users can manage vendor payments"
ON public.vendor_payments
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- Asset Write-off table
CREATE POLICY "Authenticated users can manage asset write-off"
ON public.asset_write_off
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- Fix database function security issue
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;