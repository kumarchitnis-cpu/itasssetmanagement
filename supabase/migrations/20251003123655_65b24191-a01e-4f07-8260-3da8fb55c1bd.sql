-- CRITICAL SECURITY FIX: Remove overly permissive RLS policies that override role-based access
DROP POLICY IF EXISTS "Authenticated users can manage purchase orders" ON public.purchase_orders;
DROP POLICY IF EXISTS "Authenticated users can manage vendor payments" ON public.vendor_payments;
DROP POLICY IF EXISTS "Authenticated users can manage asset write-off" ON public.asset_write_off;

-- CRITICAL SECURITY FIX: Secure user_roles table to prevent privilege escalation
-- Only admins can insert new user roles
CREATE POLICY "Admins can insert user roles"
ON public.user_roles
FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Only admins can update user roles
CREATE POLICY "Admins can update user roles"
ON public.user_roles
FOR UPDATE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Only admins can delete user roles
CREATE POLICY "Admins can delete user roles"
ON public.user_roles
FOR DELETE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

-- SECURITY FIX: Explicitly prevent direct profile inserts (only via trigger)
CREATE POLICY "Profiles created by system only"
ON public.profiles
FOR INSERT
TO authenticated
WITH CHECK (false);