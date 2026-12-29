-- Additive Plat session layout and OCR cache. Safe to re-run.

SET search_path TO public, pg_catalog, pg_temp;

ALTER TABLE public.plat_upload_sessions ADD COLUMN IF NOT EXISTS logbook_layout JSONB;
ALTER TABLE public.plat_pages ADD COLUMN IF NOT EXISTS ocr_json JSONB;

COMMENT ON COLUMN public.plat_upload_sessions.logbook_layout IS
  'Staff-configured Digifi column layout for this pilot logbook session.';

COMMENT ON COLUMN public.plat_pages.ocr_json IS
  'Cached Digifi OCR result for this page or its spread primary page.';
