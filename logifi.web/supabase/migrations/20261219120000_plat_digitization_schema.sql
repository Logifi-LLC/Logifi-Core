-- Logifi Plat photo-digitization schema and RLS.
-- Separate from Digifi companion-capture tables. Leaves the CFI signing
-- role column unchanged.
-- is_plat / plat_page_id are metadata and are omitted from the entry hash.

SET search_path TO public, pg_catalog, pg_temp;

-- ============================================================================
-- user_profiles.platform_role
-- ============================================================================

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS platform_role TEXT NOT NULL DEFAULT 'pilot';

ALTER TABLE public.user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_platform_role_check;

ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_platform_role_check
  CHECK (platform_role IN ('pilot', 'plat_worker', 'admin'));

COMMENT ON COLUMN public.user_profiles.platform_role IS
  'Platform staff role: pilot, plat_worker, or admin. Distinct from CFI signing role.';

REVOKE ALL (platform_role) ON TABLE public.user_profiles FROM PUBLIC, anon;

GRANT SELECT (platform_role)
  ON TABLE public.user_profiles
  TO authenticated;

GRANT SELECT (platform_role),
      INSERT (platform_role),
      UPDATE (platform_role)
  ON TABLE public.user_profiles
  TO service_role;

-- ============================================================================
-- Role helpers. Created before the protection trigger and storage policies.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_logifi_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles
    WHERE id = (SELECT auth.uid())
      AND platform_role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_plat_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles
    WHERE id = (SELECT auth.uid())
      AND platform_role IN ('admin', 'plat_worker')
  );
$$;

COMMENT ON FUNCTION public.is_logifi_admin() IS
  'True when auth.uid() has user_profiles.platform_role = admin.';

COMMENT ON FUNCTION public.is_plat_staff() IS
  'True when auth.uid() has platform_role admin or plat_worker.';

REVOKE ALL ON FUNCTION public.is_logifi_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_plat_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_logifi_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_plat_staff() TO authenticated, service_role;

-- ============================================================================
-- Protect platform_role. Drop first so the seed UPDATE can re-run.
-- ============================================================================

DROP TRIGGER IF EXISTS protect_user_profile_platform_role_trigger ON public.user_profiles;

UPDATE public.user_profiles up
SET platform_role = 'admin'
FROM auth.users u
WHERE up.id = u.id
  AND lower(u.email) = lower('derek.farmer@logifi.io')
  AND up.platform_role IS DISTINCT FROM 'admin';

CREATE OR REPLACE FUNCTION public.protect_user_profile_platform_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_catalog, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.platform_role IS DISTINCT FROM 'pilot'
       AND COALESCE(auth.role(), '') <> 'service_role'
       AND NOT public.is_logifi_admin() THEN
      RAISE EXCEPTION 'platform_role cannot be set by this caller'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.platform_role IS DISTINCT FROM OLD.platform_role
       AND COALESCE(auth.role(), '') <> 'service_role'
       AND NOT public.is_logifi_admin() THEN
      RAISE EXCEPTION 'platform_role cannot be changed by this caller'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.protect_user_profile_platform_role() IS
  'Rejects platform_role writes unless the caller is service_role or a Logifi admin.';

REVOKE ALL ON FUNCTION public.protect_user_profile_platform_role() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER protect_user_profile_platform_role_trigger
  BEFORE INSERT OR UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_user_profile_platform_role();

-- Keep the dashboard helper name; authorization now comes from platform_role.
CREATE OR REPLACE FUNCTION public.is_logifi_white_glove_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog, pg_temp
AS $$
  SELECT public.is_logifi_admin();
$$;

COMMENT ON FUNCTION public.is_logifi_white_glove_admin() IS
  'Backward-compatible alias for public.is_logifi_admin().';

REVOKE ALL ON FUNCTION public.is_logifi_white_glove_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_logifi_white_glove_admin() TO authenticated, service_role;

-- ============================================================================
-- storage.objects on the private logbooks bucket
-- Insert/update stay owner-prefix only. Workers may read; only owner or admin
-- may delete original photos.
-- ============================================================================

DROP POLICY IF EXISTS logbooks_select_own_or_admin ON storage.objects;
CREATE POLICY logbooks_select_own_or_admin
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'logbooks'
    AND (
      (storage.foldername(name))[1] = ((SELECT auth.uid()))::text
      OR public.is_plat_staff()
    )
  );

DROP POLICY IF EXISTS logbooks_delete_own_or_admin ON storage.objects;
CREATE POLICY logbooks_delete_own_or_admin
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'logbooks'
    AND (
      (storage.foldername(name))[1] = ((SELECT auth.uid()))::text
      OR public.is_logifi_admin()
    )
  );

-- ============================================================================
-- plat_upload_sessions
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.plat_upload_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed', 'expired')),
  max_photos INTEGER NOT NULL DEFAULT 500 CHECK (max_photos > 0),
  expires_at TIMESTAMPTZ NOT NULL,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_plat_upload_sessions_user_created
  ON public.plat_upload_sessions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_plat_upload_sessions_token
  ON public.plat_upload_sessions (token);

COMMENT ON TABLE public.plat_upload_sessions IS
  'Plat photo-upload sessions. Separate from Digifi companion capture.';

ALTER TABLE public.plat_upload_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS plat_upload_sessions_select_own_or_staff ON public.plat_upload_sessions;
CREATE POLICY plat_upload_sessions_select_own_or_staff
  ON public.plat_upload_sessions FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR public.is_plat_staff()
  );

DROP POLICY IF EXISTS plat_upload_sessions_insert_own_or_admin ON public.plat_upload_sessions;
CREATE POLICY plat_upload_sessions_insert_own_or_admin
  ON public.plat_upload_sessions FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_logifi_admin()
    OR (
      (SELECT auth.uid()) = user_id
      AND (created_by IS NULL OR created_by = (SELECT auth.uid()))
    )
  );

DROP POLICY IF EXISTS plat_upload_sessions_update_own_or_admin ON public.plat_upload_sessions;
CREATE POLICY plat_upload_sessions_update_own_or_admin
  ON public.plat_upload_sessions FOR UPDATE
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR public.is_logifi_admin()
  )
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    OR public.is_logifi_admin()
  );

DROP POLICY IF EXISTS plat_upload_sessions_delete_admin ON public.plat_upload_sessions;
CREATE POLICY plat_upload_sessions_delete_admin
  ON public.plat_upload_sessions FOR DELETE
  TO authenticated
  USING (public.is_logifi_admin());

REVOKE ALL ON TABLE public.plat_upload_sessions FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.plat_upload_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.plat_upload_sessions TO service_role;

DROP TRIGGER IF EXISTS update_plat_upload_sessions_updated_at ON public.plat_upload_sessions;
CREATE TRIGGER update_plat_upload_sessions_updated_at
  BEFORE UPDATE ON public.plat_upload_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================================
-- plat_pages
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.plat_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id UUID REFERENCES public.plat_upload_sessions(id) ON DELETE SET NULL,
  assigned_worker_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  storage_bucket TEXT NOT NULL DEFAULT 'logbooks',
  storage_path TEXT NOT NULL UNIQUE,
  page_number INTEGER CHECK (page_number IS NULL OR page_number > 0),
  ai_extracted JSONB,
  confidence JSONB,
  worker_corrections JSONB,
  status TEXT NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded', 'extracted', 'in_review', 'approved', 'imported', 'rejected')),
  import_batch_id UUID REFERENCES public.import_batches(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_plat_pages_user_page_number
  ON public.plat_pages (user_id, page_number);
CREATE INDEX IF NOT EXISTS idx_plat_pages_status_created
  ON public.plat_pages (status, created_at);
CREATE INDEX IF NOT EXISTS idx_plat_pages_assigned_worker_status
  ON public.plat_pages (assigned_worker_id, status);

COMMENT ON TABLE public.plat_pages IS
  'Per-page Plat staging rows for photo digitization review and import.';

ALTER TABLE public.plat_pages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS plat_pages_select_own_or_staff ON public.plat_pages;
CREATE POLICY plat_pages_select_own_or_staff
  ON public.plat_pages FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR public.is_plat_staff()
  );

DROP POLICY IF EXISTS plat_pages_insert_own_uploaded ON public.plat_pages;
CREATE POLICY plat_pages_insert_own_uploaded
  ON public.plat_pages FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND status = 'uploaded'
    AND assigned_worker_id IS NULL
    AND import_batch_id IS NULL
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

DROP POLICY IF EXISTS plat_pages_update_staff ON public.plat_pages;
CREATE POLICY plat_pages_update_staff
  ON public.plat_pages FOR UPDATE
  TO authenticated
  USING (public.is_plat_staff())
  WITH CHECK (public.is_plat_staff());

DROP POLICY IF EXISTS plat_pages_delete_admin ON public.plat_pages;
CREATE POLICY plat_pages_delete_admin
  ON public.plat_pages FOR DELETE
  TO authenticated
  USING (public.is_logifi_admin());

REVOKE ALL ON TABLE public.plat_pages FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.plat_pages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.plat_pages TO service_role;

DROP TRIGGER IF EXISTS update_plat_pages_updated_at ON public.plat_pages;
CREATE TRIGGER update_plat_pages_updated_at
  BEFORE UPDATE ON public.plat_pages
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================================
-- log_entries Plat link columns. Inherit existing log_entries RLS and grants.
-- ============================================================================

ALTER TABLE public.log_entries
  ADD COLUMN IF NOT EXISTS is_plat BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.log_entries
  ADD COLUMN IF NOT EXISTS plat_page_id UUID REFERENCES public.plat_pages(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.log_entries.is_plat IS
  'True when this flight was imported from a Plat digitization page.';

COMMENT ON COLUMN public.log_entries.plat_page_id IS
  'Source plat_pages row when the flight came from Plat. SET NULL if the page is removed.';

CREATE INDEX IF NOT EXISTS idx_log_entries_plat_page_id
  ON public.log_entries (plat_page_id)
  WHERE plat_page_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_log_entries_user_id_is_plat
  ON public.log_entries (user_id)
  WHERE is_plat = TRUE;
