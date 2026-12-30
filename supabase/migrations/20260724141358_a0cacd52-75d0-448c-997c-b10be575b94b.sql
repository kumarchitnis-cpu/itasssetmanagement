
-- 1. approval_policies
CREATE TABLE public.approval_policies (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL,
  description text,
  entity_type text NOT NULL CHECK (entity_type IN ('purchase_requisition','purchase_order','rfq','invoice')),
  min_amount numeric,
  max_amount numeric,
  department text,
  category text,
  priority text,
  is_emergency boolean,
  mode text NOT NULL DEFAULT 'sequential' CHECK (mode IN ('sequential','parallel')),
  auto_approve boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  priority_order integer NOT NULL DEFAULT 100,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.approval_policies TO authenticated;
GRANT ALL ON public.approval_policies TO service_role;
ALTER TABLE public.approval_policies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Everyone can read approval policies" ON public.approval_policies FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage approval policies" ON public.approval_policies FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER trg_approval_policies_updated BEFORE UPDATE ON public.approval_policies
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2. approval_policy_steps
CREATE TABLE public.approval_policy_steps (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  policy_id uuid NOT NULL REFERENCES public.approval_policies(id) ON DELETE CASCADE,
  step_order integer NOT NULL,
  name text,
  approver_role text,
  approver_user_id uuid,
  sla_hours numeric NOT NULL DEFAULT 24,
  escalate_to_role text,
  escalate_after_hours numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (policy_id, step_order)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.approval_policy_steps TO authenticated;
GRANT ALL ON public.approval_policy_steps TO service_role;
ALTER TABLE public.approval_policy_steps ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Everyone reads policy steps" ON public.approval_policy_steps FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage policy steps" ON public.approval_policy_steps FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER trg_approval_policy_steps_updated BEFORE UPDATE ON public.approval_policy_steps
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 3. approval_delegations
CREATE TABLE public.approval_delegations (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL,
  delegate_id uuid NOT NULL,
  reason text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CHECK (delegate_id <> user_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.approval_delegations TO authenticated;
GRANT ALL ON public.approval_delegations TO service_role;
ALTER TABLE public.approval_delegations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users see own delegations or delegated-to or admin"
  ON public.approval_delegations FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR auth.uid() = delegate_id OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "Users manage own delegations"
  ON public.approval_delegations FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "Users update own delegations"
  ON public.approval_delegations FOR UPDATE TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'))
  WITH CHECK (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "Users delete own delegations"
  ON public.approval_delegations FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'));
CREATE TRIGGER trg_approval_delegations_updated BEFORE UPDATE ON public.approval_delegations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 4. approval_reminders_log
CREATE TABLE public.approval_reminders_log (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  approval_id uuid NOT NULL REFERENCES public.approvals(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('reminder','escalation')),
  sent_to uuid,
  channel text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.approval_reminders_log TO authenticated;
GRANT ALL ON public.approval_reminders_log TO service_role;
ALTER TABLE public.approval_reminders_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read reminders log" ON public.approval_reminders_log FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'));
CREATE POLICY "System inserts reminders" ON public.approval_reminders_log FOR INSERT TO authenticated
  WITH CHECK (true);

-- 5. Extend approvals
ALTER TABLE public.approvals
  ADD COLUMN IF NOT EXISTS policy_id uuid REFERENCES public.approval_policies(id),
  ADD COLUMN IF NOT EXISTS policy_step_id uuid REFERENCES public.approval_policy_steps(id),
  ADD COLUMN IF NOT EXISTS is_parallel boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sla_hours numeric,
  ADD COLUMN IF NOT EXISTS sla_due_at timestamptz,
  ADD COLUMN IF NOT EXISTS escalated_at timestamptz,
  ADD COLUMN IF NOT EXISTS escalated_to uuid,
  ADD COLUMN IF NOT EXISTS delegated_from uuid,
  ADD COLUMN IF NOT EXISTS signature_hash text,
  ADD COLUMN IF NOT EXISTS signature_ip text,
  ADD COLUMN IF NOT EXISTS signature_name text,
  ADD COLUMN IF NOT EXISTS signed_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_reminder_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_approvals_entity ON public.approvals(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_approvals_status_due ON public.approvals(status, sla_due_at) WHERE status = 'pending';

-- 6. Helper to resolve active delegate at approval time
CREATE OR REPLACE FUNCTION public.get_active_delegate(_user_id uuid)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT delegate_id FROM public.approval_delegations
  WHERE user_id = _user_id AND is_active = true
    AND starts_at <= now() AND ends_at >= now()
  ORDER BY created_at DESC LIMIT 1;
$$;
