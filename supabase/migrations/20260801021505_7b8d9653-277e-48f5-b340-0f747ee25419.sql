REVOKE ALL ON FUNCTION public.vendor_payment_allocate_budget() FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.vendor_payment_sync_spend() FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.budget_audit_trigger() FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.budget_transfer_apply() FROM anon, authenticated;