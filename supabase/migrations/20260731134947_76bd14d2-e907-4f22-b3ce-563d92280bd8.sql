-- ============ BUDGETS ============
CREATE TABLE public.budgets (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  budget_name text NOT NULL,
  fiscal_year integer NOT NULL,
  department text,
  cost_center text,
  project_code text,
  budget_type text NOT NULL DEFAULT 'annual',
  expense_class text NOT NULL DEFAULT 'opex',
  currency text NOT NULL DEFAULT 'INR',
  total_amount numeric NOT NULL DEFAULT 0,
  period_start date,
  period_end date,
  status text NOT NULL DEFAULT 'draft',
  approved_by uuid,
  approved_at timestamptz,
  rejection_reason text,
  alert_threshold_pct integer NOT NULL DEFAULT 80,
  block_overspend boolean NOT NULL DEFAULT false,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.budgets TO authenticated;
GRANT ALL ON public.budgets TO service_role;
ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "budgets_select_auth" ON public.budgets
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "budgets_insert_mgr" ON public.budgets
  FOR INSERT TO authenticated WITH CHECK (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "budgets_update_mgr" ON public.budgets
  FOR UPDATE TO authenticated USING (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "budgets_delete_admin" ON public.budgets
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER set_budgets_created_by BEFORE INSERT ON public.budgets
  FOR EACH ROW EXECUTE FUNCTION public.set_created_by();
CREATE TRIGGER update_budgets_updated_at BEFORE UPDATE ON public.budgets
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ MONTHLY ALLOCATIONS ============
CREATE TABLE public.budget_allocations (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  budget_id uuid NOT NULL REFERENCES public.budgets(id) ON DELETE CASCADE,
  period_month integer NOT NULL CHECK (period_month BETWEEN 1 AND 12),
  allocated_amount numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (budget_id, period_month)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.budget_allocations TO authenticated;
GRANT ALL ON public.budget_allocations TO service_role;
ALTER TABLE public.budget_allocations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "budget_alloc_select_auth" ON public.budget_allocations
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "budget_alloc_write_mgr" ON public.budget_allocations
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE TRIGGER update_budget_allocations_updated_at BEFORE UPDATE ON public.budget_allocations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ SPEND ENTRIES ============
CREATE TABLE public.budget_spend_entries (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  budget_id uuid NOT NULL REFERENCES public.budgets(id) ON DELETE CASCADE,
  entry_type text NOT NULL DEFAULT 'actual',
  entity_type text,
  entity_id uuid,
  reference text,
  description text,
  amount numeric NOT NULL DEFAULT 0,
  spend_date date NOT NULL DEFAULT CURRENT_DATE,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.budget_spend_entries TO authenticated;
GRANT ALL ON public.budget_spend_entries TO service_role;
ALTER TABLE public.budget_spend_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "budget_spend_select_auth" ON public.budget_spend_entries
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "budget_spend_insert_mgr" ON public.budget_spend_entries
  FOR INSERT TO authenticated WITH CHECK (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "budget_spend_update_mgr" ON public.budget_spend_entries
  FOR UPDATE TO authenticated USING (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "budget_spend_delete_admin" ON public.budget_spend_entries
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER set_budget_spend_created_by BEFORE INSERT ON public.budget_spend_entries
  FOR EACH ROW EXECUTE FUNCTION public.set_created_by();
CREATE TRIGGER update_budget_spend_updated_at BEFORE UPDATE ON public.budget_spend_entries
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_budget_spend_budget ON public.budget_spend_entries(budget_id);
CREATE INDEX idx_budgets_fy ON public.budgets(fiscal_year);