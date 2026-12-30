
ALTER VIEW public.three_way_match SET (security_invoker = true);

CREATE OR REPLACE FUNCTION public.generate_grn_number()
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE n bigint;
BEGIN
  n := nextval('public.grn_number_seq');
  RETURN 'GRN-' || to_char(now(), 'YYYY') || '-' || lpad(n::text, 6, '0');
END; $$;

CREATE OR REPLACE FUNCTION public.generate_prn_number()
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE n bigint;
BEGIN
  n := nextval('public.prn_number_seq');
  RETURN 'PRN-' || to_char(now(), 'YYYY') || '-' || lpad(n::text, 6, '0');
END; $$;

REVOKE EXECUTE ON FUNCTION public.generate_grn_number() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.generate_prn_number() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_grn_number() TO authenticated;
GRANT EXECUTE ON FUNCTION public.generate_prn_number() TO authenticated;
GRANT USAGE ON SEQUENCE public.grn_number_seq TO authenticated;
GRANT USAGE ON SEQUENCE public.prn_number_seq TO authenticated;
