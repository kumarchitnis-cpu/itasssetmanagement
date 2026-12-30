-- Extend existing notification_preferences with new alert categories + channels
ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS invoice_due_alerts boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS invoice_overdue_alerts boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS slack_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sms_enabled boolean NOT NULL DEFAULT false;

-- Per-user channel destinations
CREATE TABLE IF NOT EXISTS public.notification_channels (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  slack_webhook_url text,
  sms_phone text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.notification_channels TO authenticated;
GRANT ALL ON public.notification_channels TO service_role;

ALTER TABLE public.notification_channels ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own channels select" ON public.notification_channels
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "own channels insert" ON public.notification_channels
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
CREATE POLICY "own channels update" ON public.notification_channels
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "own channels delete" ON public.notification_channels
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

CREATE TRIGGER trg_notif_channels_updated_at BEFORE UPDATE ON public.notification_channels
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();