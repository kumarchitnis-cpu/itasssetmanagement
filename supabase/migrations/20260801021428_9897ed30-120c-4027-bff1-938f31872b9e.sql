-- 1) Audit log
CREATE TABLE public.budget_audit_log (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  budget_id UUID REFERENCES public.budgets(id) ON DELETE CASCADE,
  transfer_id UUID,
  action TEXT NOT NULL,
  actor_id UUID,
  amount NUMERIC,
  old_data JSONB,
  new_data JSONB,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.budget_audit_log TO authenticated;
GRANT ALL ON public.budget_audit_log TO service_role;
ALTER TABLE public.budget_audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers and admins can view budget audit log"
  ON public.budget_audit_log FOR SELECT TO authenticated
  USING (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "Authenticated can insert budget audit log"
  ON public.budget_audit_log FOR INSERT TO authenticated
  WITH CHECK (actor_id IS NULL OR actor_id = auth.uid());
CREATE INDEX idx_budget_audit_log_budget ON public.budget_audit_log(budget_id, created_at DESC);
CREATE INDEX idx_budget_audit_log_transfer ON public.budget_audit_log(transfer_id, created_at DESC);

-- 2) Transfers
CREATE TABLE public.budget_transfers (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  from_budget_id UUID NOT NULL REFERENCES public.budgets(id) ON DELETE CASCADE,
  to_budget_id UUID NOT NULL REFERENCES public.budgets(id) ON DELETE CASCADE,
  amount NUMERIC NOT NULL DEFAULT 0,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  from_balance_before NUMERIC,
  from_balance_after NUMERIC,
  to_balance_before NUMERIC,
  to_balance_after NUMERIC,
  requested_by UUID,
  requested_at TIMESTAMPTZ,
  decided_by UUID,
  decided_at TIMESTAMPTZ,
  decision_notes TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.budget_transfers TO authenticated;
GRANT ALL ON public.budget_transfers TO service_role;
ALTER TABLE public.budget_transfers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "View own or privileged budget transfers"
  ON public.budget_transfers FOR SELECT TO authenticated
  USING (created_by = auth.uid() OR requested_by = auth.uid() OR public.is_admin_or_manager(auth.uid()));
CREATE POLICY "Create own budget transfers"
  ON public.budget_transfers FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());
CREATE POLICY "Update own draft or privileged budget transfers"
  ON public.budget_transfers FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR (created_by = auth.uid() AND status IN ('draft','pending')))
  WITH CHECK (public.is_admin_or_manager(auth.uid()) OR (created_by = auth.uid() AND status IN ('draft','pending')));
CREATE POLICY "Delete own draft or privileged budget transfers"
  ON public.budget_transfers FOR DELETE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()) OR (created_by = auth.uid() AND status = 'draft'));
CREATE INDEX idx_budget_transfers_status ON public.budget_transfers(status);
CREATE TRIGGER budget_transfers_set_created_by BEFORE INSERT ON public.budget_transfers
  FOR EACH ROW EXECUTE FUNCTION public.set_created_by();
CREATE TRIGGER budget_transfers_updated_at BEFORE UPDATE ON public.budget_transfers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 3) Vendor payment allocation fields
ALTER TABLE public.vendor_payments
  ADD COLUMN IF NOT EXISTS budget_id UUID REFERENCES public.budgets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cost_center TEXT,
  ADD COLUMN IF NOT EXISTS expense_class TEXT,
  ADD COLUMN IF NOT EXISTS department TEXT,
  ADD COLUMN IF NOT EXISTS project_code TEXT;
CREATE INDEX IF NOT EXISTS idx_vendor_payments_budget ON public.vendor_payments(budget_id);

-- 4) Auto-allocate vendor payments into budget_spend_entries
CREATE OR REPLACE FUNCTION public.vendor_payment_allocate_budget()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b public.budgets;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.budget_spend_entries
     WHERE entity_type = 'vendor_payment' AND entity_id = OLD.id;
    RETURN OLD;
  END IF;

  -- Inherit cost center / class / department from the budget when not set
  IF NEW.budget_id IS NOT NULL THEN
    SELECT * INTO b FROM public.budgets WHERE id = NEW.budget_id;
    IF b.id IS NOT NULL THEN
      NEW.cost_center := COALESCE(NEW.cost_center, b.cost_center);
      NEW.department := COALESCE(NEW.department, b.department);
      NEW.project_code := COALESCE(NEW.project_code, b.project_code);
      NEW.expense_class := COALESCE(NEW.expense_class, b.expense_class);
    END IF;
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.vendor_payment_sync_spend()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.budget_spend_entries
   WHERE entity_type = 'vendor_payment' AND entity_id = NEW.id;

  IF NEW.budget_id IS NOT NULL THEN
    INSERT INTO public.budget_spend_entries
      (budget_id, entry_type, amount, spend_date, description, reference, entity_type, entity_id, created_by)
    VALUES
      (NEW.budget_id, 'actual', NEW.payment_amount, NEW.payment_date,
       'Vendor payment allocation', NEW.transaction_reference, 'vendor_payment', NEW.id, auth.uid());
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER vendor_payments_allocate_bi BEFORE INSERT OR UPDATE ON public.vendor_payments
  FOR EACH ROW EXECUTE FUNCTION public.vendor_payment_allocate_budget();
CREATE TRIGGER vendor_payments_allocate_bd BEFORE DELETE ON public.vendor_payments
  FOR EACH ROW EXECUTE FUNCTION public.vendor_payment_allocate_budget();
CREATE TRIGGER vendor_payments_sync_spend AFTER INSERT OR UPDATE ON public.vendor_payments
  FOR EACH ROW EXECUTE FUNCTION public.vendor_payment_sync_spend();

-- 5) Audit triggers on budgets / spend entries / transfers
CREATE OR REPLACE FUNCTION public.budget_audit_trigger()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _action TEXT;
BEGIN
  IF TG_TABLE_NAME = 'budgets' THEN
    IF TG_OP = 'INSERT' THEN
      _action := 'budget_created';
      INSERT INTO public.budget_audit_log (budget_id, action, actor_id, amount, new_data)
      VALUES (NEW.id, _action, auth.uid(), NEW.total_amount, to_jsonb(NEW));
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.status IS DISTINCT FROM OLD.status THEN
        _action := 'budget_' || NEW.status;
      ELSE
        _action := 'budget_updated';
      END IF;
      INSERT INTO public.budget_audit_log (budget_id, action, actor_id, amount, old_data, new_data, notes)
      VALUES (NEW.id, _action, auth.uid(), NEW.total_amount, to_jsonb(OLD), to_jsonb(NEW), NEW.rejection_reason);
    ELSE
      INSERT INTO public.budget_audit_log (budget_id, action, actor_id, amount, old_data)
      VALUES (OLD.id, 'budget_deleted', auth.uid(), OLD.total_amount, to_jsonb(OLD));
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'budget_spend_entries' THEN
    IF TG_OP = 'DELETE' THEN
      INSERT INTO public.budget_audit_log (budget_id, action, actor_id, amount, old_data)
      VALUES (OLD.budget_id, 'spend_removed', auth.uid(), OLD.amount, to_jsonb(OLD));
      RETURN OLD;
    END IF;
    INSERT INTO public.budget_audit_log (budget_id, action, actor_id, amount, old_data, new_data)
    VALUES (NEW.budget_id,
            CASE WHEN TG_OP = 'INSERT' THEN 'spend_added' ELSE 'spend_updated' END,
            auth.uid(), NEW.amount,
            CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE NULL END, to_jsonb(NEW));
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'budget_transfers' THEN
    IF TG_OP = 'INSERT' THEN
      INSERT INTO public.budget_audit_log (budget_id, transfer_id, action, actor_id, amount, new_data, notes)
      VALUES (NEW.from_budget_id, NEW.id, 'transfer_' || NEW.status, auth.uid(), NEW.amount, to_jsonb(NEW), NEW.reason);
    ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
      INSERT INTO public.budget_audit_log (budget_id, transfer_id, action, actor_id, amount, old_data, new_data, notes)
      VALUES (NEW.from_budget_id, NEW.id, 'transfer_' || NEW.status, auth.uid(), NEW.amount, to_jsonb(OLD), to_jsonb(NEW), COALESCE(NEW.decision_notes, NEW.reason));
    END IF;
    RETURN NEW;
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER budgets_audit AFTER INSERT OR UPDATE OR DELETE ON public.budgets
  FOR EACH ROW EXECUTE FUNCTION public.budget_audit_trigger();
CREATE TRIGGER budget_spend_entries_audit AFTER INSERT OR UPDATE OR DELETE ON public.budget_spend_entries
  FOR EACH ROW EXECUTE FUNCTION public.budget_audit_trigger();
CREATE TRIGGER budget_transfers_audit AFTER INSERT OR UPDATE ON public.budget_transfers
  FOR EACH ROW EXECUTE FUNCTION public.budget_audit_trigger();

-- 6) Apply approved transfers to budget totals
CREATE OR REPLACE FUNCTION public.budget_transfer_apply()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  from_total NUMERIC;
  to_total NUMERIC;
BEGIN
  IF NEW.status = 'approved' AND OLD.status IS DISTINCT FROM 'approved' THEN
    SELECT total_amount INTO from_total FROM public.budgets WHERE id = NEW.from_budget_id;
    SELECT total_amount INTO to_total FROM public.budgets WHERE id = NEW.to_budget_id;
    IF from_total IS NULL OR to_total IS NULL THEN
      RAISE EXCEPTION 'Transfer budgets not found';
    END IF;
    IF NEW.amount <= 0 THEN
      RAISE EXCEPTION 'Transfer amount must be greater than zero';
    END IF;
    IF NEW.amount > from_total THEN
      RAISE EXCEPTION 'Transfer amount exceeds source budget total';
    END IF;

    NEW.from_balance_before := from_total;
    NEW.to_balance_before := to_total;
    NEW.from_balance_after := from_total - NEW.amount;
    NEW.to_balance_after := to_total + NEW.amount;
    NEW.decided_at := COALESCE(NEW.decided_at, now());
    NEW.decided_by := COALESCE(NEW.decided_by, auth.uid());

    UPDATE public.budgets SET total_amount = NEW.from_balance_after, updated_at = now() WHERE id = NEW.from_budget_id;
    UPDATE public.budgets SET total_amount = NEW.to_balance_after, updated_at = now() WHERE id = NEW.to_budget_id;
  ELSIF NEW.status = 'rejected' AND OLD.status IS DISTINCT FROM 'rejected' THEN
    NEW.decided_at := COALESCE(NEW.decided_at, now());
    NEW.decided_by := COALESCE(NEW.decided_by, auth.uid());
  ELSIF NEW.status = 'pending' AND OLD.status IS DISTINCT FROM 'pending' THEN
    NEW.requested_at := COALESCE(NEW.requested_at, now());
    NEW.requested_by := COALESCE(NEW.requested_by, auth.uid());
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER budget_transfers_apply BEFORE UPDATE ON public.budget_transfers
  FOR EACH ROW EXECUTE FUNCTION public.budget_transfer_apply();