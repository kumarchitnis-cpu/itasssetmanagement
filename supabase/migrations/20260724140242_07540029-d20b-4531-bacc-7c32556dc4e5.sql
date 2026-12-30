
-- Extend purchase_requisitions with new classification and lifecycle fields
ALTER TABLE public.purchase_requisitions
  ADD COLUMN IF NOT EXISTS cost_center text,
  ADD COLUMN IF NOT EXISTS project_code text,
  ADD COLUMN IF NOT EXISTS is_emergency boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_recurring boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS recurrence_interval text,
  ADD COLUMN IF NOT EXISTS next_recurrence_date date,
  ADD COLUMN IF NOT EXISTS parent_pr_id uuid REFERENCES public.purchase_requisitions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS template_id uuid,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid,
  ADD COLUMN IF NOT EXISTS cancelled_reason text;

-- PR attachments -----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pr_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pr_id uuid NOT NULL REFERENCES public.purchase_requisitions(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('quotation','supporting')),
  file_url text NOT NULL,
  file_name text,
  content_type text,
  size_bytes bigint,
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pr_attachments_pr_id_idx ON public.pr_attachments(pr_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pr_attachments TO authenticated;
GRANT ALL ON public.pr_attachments TO service_role;

ALTER TABLE public.pr_attachments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pr_attachments_select_related"
  ON public.pr_attachments FOR SELECT TO authenticated
  USING (
    public.is_admin_or_manager(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.purchase_requisitions pr
      WHERE pr.id = pr_attachments.pr_id
        AND pr.requester_id = auth.uid()
    )
  );

CREATE POLICY "pr_attachments_insert_owner"
  ON public.pr_attachments FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND (
      public.is_admin_or_manager(auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.purchase_requisitions pr
        WHERE pr.id = pr_attachments.pr_id
          AND pr.requester_id = auth.uid()
      )
    )
  );

CREATE POLICY "pr_attachments_delete_owner_or_admin"
  ON public.pr_attachments FOR DELETE TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR uploaded_by = auth.uid()
  );

-- PR comments --------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pr_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pr_id uuid NOT NULL REFERENCES public.purchase_requisitions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  comment text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pr_comments_pr_id_idx ON public.pr_comments(pr_id);

GRANT SELECT, INSERT, DELETE ON public.pr_comments TO authenticated;
GRANT ALL ON public.pr_comments TO service_role;

ALTER TABLE public.pr_comments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pr_comments_select_related"
  ON public.pr_comments FOR SELECT TO authenticated
  USING (
    public.is_admin_or_manager(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.purchase_requisitions pr
      WHERE pr.id = pr_comments.pr_id
        AND pr.requester_id = auth.uid()
    )
  );

CREATE POLICY "pr_comments_insert_self"
  ON public.pr_comments FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (
      public.is_admin_or_manager(auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.purchase_requisitions pr
        WHERE pr.id = pr_comments.pr_id
          AND pr.requester_id = auth.uid()
      )
    )
  );

CREATE POLICY "pr_comments_delete_admin_or_author"
  ON public.pr_comments FOR DELETE TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR user_id = auth.uid()
  );

-- PR templates -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pr_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  department text,
  cost_center text,
  priority text,
  default_line_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pr_templates_active_idx ON public.pr_templates(is_active);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pr_templates TO authenticated;
GRANT ALL ON public.pr_templates TO service_role;

ALTER TABLE public.pr_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pr_templates_select_all_authenticated"
  ON public.pr_templates FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "pr_templates_insert_manager"
  ON public.pr_templates FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager(auth.uid()) AND created_by = auth.uid());

CREATE POLICY "pr_templates_update_manager"
  ON public.pr_templates FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE POLICY "pr_templates_delete_admin"
  ON public.pr_templates FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER pr_templates_set_updated_at
  BEFORE UPDATE ON public.pr_templates
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- FK from PRs to templates (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'purchase_requisitions_template_id_fkey'
  ) THEN
    ALTER TABLE public.purchase_requisitions
      ADD CONSTRAINT purchase_requisitions_template_id_fkey
      FOREIGN KEY (template_id)
      REFERENCES public.pr_templates(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Storage RLS for pr-attachments bucket (bucket created via storage_create_bucket tool)
CREATE POLICY "pr-attachments read owner or manager"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'pr-attachments'
    AND (
      public.is_admin_or_manager(auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.purchase_requisitions pr
        WHERE pr.id::text = split_part(name, '/', 1)
          AND pr.requester_id = auth.uid()
      )
    )
  );

CREATE POLICY "pr-attachments write owner or manager"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'pr-attachments'
    AND (
      public.is_admin_or_manager(auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.purchase_requisitions pr
        WHERE pr.id::text = split_part(name, '/', 1)
          AND pr.requester_id = auth.uid()
      )
    )
  );

CREATE POLICY "pr-attachments delete owner or admin"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'pr-attachments'
    AND (
      public.has_role(auth.uid(), 'admin')
      OR owner = auth.uid()
    )
  );
