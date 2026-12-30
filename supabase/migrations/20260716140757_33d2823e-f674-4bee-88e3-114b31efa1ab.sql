
-- Helper: can current user approve a given PR at step 1 (manager) or step 2 (admin)
CREATE OR REPLACE FUNCTION public.can_approve_pr(_pr_id uuid, _step int)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _requester uuid;
  _uid uuid := auth.uid();
  _step1_ok boolean;
BEGIN
  IF _uid IS NULL THEN RETURN false; END IF;
  SELECT requester_id INTO _requester FROM public.purchase_requisitions WHERE id = _pr_id;
  IF _requester IS NOT NULL AND _requester = _uid THEN RETURN false; END IF;

  IF _step = 1 THEN
    RETURN public.is_admin_or_manager(_uid);
  ELSIF _step = 2 THEN
    IF NOT public.has_role(_uid, 'admin') THEN RETURN false; END IF;
    SELECT EXISTS (
      SELECT 1 FROM public.approvals
      WHERE entity_type = 'purchase_requisition'
        AND entity_id = _pr_id
        AND step_order = 1
        AND status = 'approved'
    ) INTO _step1_ok;
    RETURN _step1_ok;
  END IF;
  RETURN false;
END;
$$;

-- Replace the broad UPDATE policy with step-aware rules
DROP POLICY IF EXISTS "own or manager update requisitions" ON public.purchase_requisitions;

-- Requester may edit their own Draft (title/lines) and submit it for approval
CREATE POLICY "requester updates own draft" ON public.purchase_requisitions
  FOR UPDATE TO authenticated
  USING (requester_id = auth.uid() AND status IN ('Draft','Pending Manager Approval'))
  WITH CHECK (requester_id = auth.uid());

-- Manager step: move Pending Manager Approval -> Pending Admin Approval or Rejected
CREATE POLICY "manager step updates requisitions" ON public.purchase_requisitions
  FOR UPDATE TO authenticated
  USING (status = 'Pending Manager Approval' AND public.can_approve_pr(id, 1))
  WITH CHECK (status IN ('Pending Admin Approval','Rejected'));

-- Admin step: move Pending Admin Approval -> Approved or Rejected
CREATE POLICY "admin step updates requisitions" ON public.purchase_requisitions
  FOR UPDATE TO authenticated
  USING (status = 'Pending Admin Approval' AND public.can_approve_pr(id, 2))
  WITH CHECK (status IN ('Approved','Rejected'));

-- Tighten approvals INSERT: only when the caller can actually approve this PR at that step
DROP POLICY IF EXISTS "manager insert approvals" ON public.approvals;
DROP POLICY IF EXISTS "auth insert approvals" ON public.approvals;
CREATE POLICY "approver insert pr approvals" ON public.approvals
  FOR INSERT TO authenticated
  WITH CHECK (
    approver_id = auth.uid()
    AND (
      entity_type <> 'purchase_requisition'
      OR public.can_approve_pr(entity_id, step_order)
    )
  );
