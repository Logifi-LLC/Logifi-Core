-- Plat Portal supporting documents (spreadsheets, exports). Not plat_pages.
SET search_path TO public, pg_catalog, pg_temp;

-- ============================================================================
-- storage.buckets: plat-documents (private, 50 MB object cap)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'plat-documents',
  'plat-documents',
  false,
  52428800,
  ARRAY[
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'text/csv',
    'text/tab-separated-values',
    'application/pdf',
    'text/plain',
    'application/json',
    'application/zip',
    'application/x-iwork-numbers-sffnumbers',
    'application/vnd.apple.numbers',
    'image/png',
    'image/jpeg'
  ]
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS plat_documents_storage_insert_own ON storage.objects;
CREATE POLICY plat_documents_storage_insert_own
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'plat-documents'
    AND (storage.foldername(name))[1] = ((SELECT auth.uid()))::text
  );

DROP POLICY IF EXISTS plat_documents_storage_select_own_or_admin ON storage.objects;
CREATE POLICY plat_documents_storage_select_own_or_admin
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'plat-documents'
    AND (
      (storage.foldername(name))[1] = ((SELECT auth.uid()))::text
      OR public.is_logifi_admin()
    )
  );

DROP POLICY IF EXISTS plat_documents_storage_delete_own_or_admin ON storage.objects;
CREATE POLICY plat_documents_storage_delete_own_or_admin
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'plat-documents'
    AND (
      (storage.foldername(name))[1] = ((SELECT auth.uid()))::text
      OR public.is_logifi_admin()
    )
  );

-- ============================================================================
-- public.plat_documents
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.plat_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id UUID REFERENCES public.plat_upload_sessions(id) ON DELETE SET NULL,
  storage_bucket TEXT NOT NULL DEFAULT 'plat-documents',
  storage_path TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  mime_type TEXT,
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
  pilot_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_plat_documents_user_created
  ON public.plat_documents (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_plat_documents_session_created
  ON public.plat_documents (session_id, created_at DESC);

COMMENT ON TABLE public.plat_documents IS
  'Plat Portal supporting files (exports, spreadsheets). Not counted as plat_pages.';

ALTER TABLE public.plat_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS plat_documents_select_own_or_admin ON public.plat_documents;
CREATE POLICY plat_documents_select_own_or_admin
  ON public.plat_documents FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR public.is_logifi_admin()
  );

DROP POLICY IF EXISTS plat_documents_insert_own_session ON public.plat_documents;
CREATE POLICY plat_documents_insert_own_session
  ON public.plat_documents FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND (
      session_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.plat_upload_sessions s
        WHERE s.id = session_id
          AND s.user_id = (SELECT auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS plat_documents_delete_own_or_admin ON public.plat_documents;
CREATE POLICY plat_documents_delete_own_or_admin
  ON public.plat_documents FOR DELETE
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR public.is_logifi_admin()
  );

REVOKE ALL ON TABLE public.plat_documents FROM PUBLIC, anon;
GRANT SELECT, INSERT, DELETE ON TABLE public.plat_documents TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.plat_documents TO service_role;