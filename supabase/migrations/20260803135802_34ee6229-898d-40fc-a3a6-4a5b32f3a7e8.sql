CREATE TABLE public.budget_report_schedules (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  report_type TEXT NOT NULL DEFAULT 'audit',
  frequency TEXT NOT NULL DEFAULT 'weekly',
  export_format TEXT NOT NULL DEFAULT 'both',
  recipients TEXT[] NOT NULL DEFAULT '{}',
  filters JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_run_at TIMESTAMPTZ,
  last_status TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.budget_report_schedules TO authenticated;
GRANT ALL ON public.budget_report_schedules TO service_role;

ALTER TABLE public.budget_report_schedules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Managers and admins can view report schedules"
ON public.budget_report_schedules FOR SELECT TO authenticated
USING (public.is_admin_or_manager(auth.uid()) OR created_by = auth.uid());

CREATE POLICY "Managers and admins can create report schedules"
ON public.budget_report_schedules FOR INSERT TO authenticated
WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE POLICY "Managers and admins can update report schedules"
ON public.budget_report_schedules FOR UPDATE TO authenticated
USING (public.is_admin_or_manager(auth.uid()))
WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE POLICY "Admins can delete report schedules"
ON public.budget_report_schedules FOR DELETE TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER budget_report_schedules_created_by
BEFORE INSERT ON public.budget_report_schedules
FOR EACH ROW EXECUTE FUNCTION public.set_created_by();

CREATE TRIGGER budget_report_schedules_updated_at
BEFORE UPDATE ON public.budget_report_schedules
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();