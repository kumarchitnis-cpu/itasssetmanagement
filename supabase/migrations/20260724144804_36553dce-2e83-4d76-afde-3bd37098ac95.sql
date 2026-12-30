
-- 1. Enrich invites table
ALTER TABLE public.vendor_onboarding_invites
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS revoke_reason text,
  ADD COLUMN IF NOT EXISTS replaced_by_invite_id uuid REFERENCES public.vendor_onboarding_invites(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS last_opened_at timestamptz,
  ADD COLUMN IF NOT EXISTS open_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS email_sent_at timestamptz;

-- Backfill status for existing rows
UPDATE public.vendor_onboarding_invites
   SET status = CASE
     WHEN used_at IS NOT NULL THEN 'used'
     WHEN expires_at < now() THEN 'expired'
     ELSE 'pending'
   END
 WHERE status = 'pending';

ALTER TABLE public.vendor_onboarding_invites
  ADD CONSTRAINT vendor_onboarding_invites_status_chk
  CHECK (status IN ('pending','used','expired','revoked'));

-- 2. Audit log table
CREATE TABLE IF NOT EXISTS public.vendor_onboarding_invite_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_id uuid NOT NULL REFERENCES public.vendor_onboarding_invites(id) ON DELETE CASCADE,
  event text NOT NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.vendor_onboarding_invite_audit TO authenticated;
GRANT ALL ON public.vendor_onboarding_invite_audit TO service_role;

ALTER TABLE public.vendor_onboarding_invite_audit ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin/Manager read invite audit"
  ON public.vendor_onboarding_invite_audit FOR SELECT
  TO authenticated
  USING (public.is_admin_or_manager(auth.uid()));

CREATE POLICY "Admin/Manager write invite audit"
  ON public.vendor_onboarding_invite_audit FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE INDEX IF NOT EXISTS idx_vendor_onboarding_invite_audit_invite
  ON public.vendor_onboarding_invite_audit(invite_id, created_at DESC);
