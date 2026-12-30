GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS make VARCHAR(100);
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS model VARCHAR(100);
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS serial_number VARCHAR(100);

ALTER TABLE public.assets ADD COLUMN IF NOT EXISTS warranty_status VARCHAR(20);
ALTER TABLE public.assets ADD COLUMN IF NOT EXISTS warranty_lookup_status VARCHAR(20) DEFAULT 'pending' CHECK (warranty_lookup_status IN ('pending', 'fetching', 'success', 'failed', 'not_found'));
ALTER TABLE public.assets ADD COLUMN IF NOT EXISTS support_level VARCHAR(100);
ALTER TABLE public.assets ADD COLUMN IF NOT EXISTS service_tag_coverage TEXT;
ALTER TABLE public.assets ADD COLUMN IF NOT EXISTS warranty_error_message TEXT;