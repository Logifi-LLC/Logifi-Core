-- Additive Plat tracker and spread-side columns. Safe to re-run.

SET search_path TO public, pg_catalog, pg_temp;

ALTER TABLE public.plat_upload_sessions ADD COLUMN IF NOT EXISTS uploads_submitted_at TIMESTAMPTZ;
ALTER TABLE public.plat_pages ADD COLUMN IF NOT EXISTS spread_number INTEGER;
ALTER TABLE public.plat_pages ADD COLUMN IF NOT EXISTS page_side TEXT CHECK (page_side IS NULL OR page_side IN ('left', 'right', 'single'));

COMMENT ON COLUMN public.plat_upload_sessions.uploads_submitted_at IS
  'When the pilot marked all logbook pages uploaded for digitization.';

COMMENT ON COLUMN public.plat_pages.spread_number IS
  'Physical logbook spread number for this uploaded page.';

COMMENT ON COLUMN public.plat_pages.page_side IS
  'Which side of the spread this photo is: left, right, or single.';
