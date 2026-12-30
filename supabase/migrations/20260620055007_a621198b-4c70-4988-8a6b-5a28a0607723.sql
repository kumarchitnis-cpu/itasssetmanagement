
ALTER TABLE public.assets
  ADD COLUMN IF NOT EXISTS apple_coverage_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS apple_coverage_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS apple_coverage_verified_by uuid REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS apple_coverage_source text,
  ADD COLUMN IF NOT EXISTS apple_coverage_notes text,
  ADD COLUMN IF NOT EXISTS apple_coverage_screenshot_url text;

COMMENT ON COLUMN public.assets.apple_coverage_source IS 'How coverage was confirmed: manual_checkcoverage | gsx_api | other';
