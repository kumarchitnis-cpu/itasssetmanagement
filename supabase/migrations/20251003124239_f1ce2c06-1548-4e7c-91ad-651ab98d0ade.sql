-- SECURITY FIX: Restrict asset visibility to admins and managers only
-- Drop the overly permissive policy that allows all authenticated users to view assets
DROP POLICY IF EXISTS "All users can view assets" ON public.assets;

-- Create new policy: Only admins and managers can view assets
CREATE POLICY "Admins and managers can view assets"
ON public.assets
FOR SELECT
TO authenticated
USING (public.is_admin_or_manager(auth.uid()));