-- Additive Plat Portal notes. Safe to re-run.

SET search_path TO public, pg_catalog, pg_temp;

ALTER TABLE public.plat_upload_sessions ADD COLUMN IF NOT EXISTS pilot_notes TEXT;
ALTER TABLE public.plat_pages ADD COLUMN IF NOT EXISTS pilot_note TEXT;

COMMENT ON COLUMN public.plat_upload_sessions.pilot_notes IS
  'Pilot-authored notes for the Plat team about this upload session.';

COMMENT ON COLUMN public.plat_pages.pilot_note IS
  'Pilot-authored note for this uploaded Plat page.';
