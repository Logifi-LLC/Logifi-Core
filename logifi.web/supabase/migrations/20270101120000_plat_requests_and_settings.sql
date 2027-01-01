-- Plat sign-up queue, settings, and signup_source 'plat'.

SET search_path TO public, pg_catalog, pg_temp;

-- signup_source: allow plat
ALTER TABLE public.user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_signup_source_check;

ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_signup_source_check
  CHECK (signup_source IS NULL OR signup_source IN ('digifi', 'logifi', 'plat'));

COMMENT ON COLUMN public.user_profiles.signup_source IS
  'Product door used at sign-up: digifi, logifi, or plat.';

-- plat_settings: single-row cap for concurrent open jobs
CREATE TABLE IF NOT EXISTS public.plat_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  max_open_jobs INTEGER NOT NULL DEFAULT 3 CHECK (max_open_jobs > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.plat_settings (id, max_open_jobs)
VALUES (1, 3)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.plat_settings ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.plat_settings IS
  'Plat operator settings. max_open_jobs limits concurrent approved Plat jobs.';

DROP POLICY IF EXISTS plat_settings_select_staff ON public.plat_settings;
CREATE POLICY plat_settings_select_staff
  ON public.plat_settings FOR SELECT
  TO authenticated
  USING (public.is_logifi_admin());

-- plat_requests: pilot intake queue tied to accounts
CREATE TABLE IF NOT EXISTS public.plat_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'declined', 'closed')),
  estimated_pages INTEGER CHECK (estimated_pages IS NULL OR estimated_pages > 0),
  notes TEXT,
  upload_session_id UUID REFERENCES public.plat_upload_sessions(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_plat_requests_status_created
  ON public.plat_requests (status, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_plat_requests_user
  ON public.plat_requests (user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_plat_requests_one_open_per_user
  ON public.plat_requests (user_id)
  WHERE status IN ('pending', 'approved');

COMMENT ON TABLE public.plat_requests IS
  'Plat intake queue. One pending or approved row per pilot. Writes use service role.';

ALTER TABLE public.plat_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS plat_requests_select_own_or_admin ON public.plat_requests;
CREATE POLICY plat_requests_select_own_or_admin
  ON public.plat_requests FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR public.is_logifi_admin()
  );

REVOKE ALL ON TABLE public.plat_settings FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.plat_settings TO authenticated;
GRANT ALL ON TABLE public.plat_settings TO service_role;

REVOKE ALL ON TABLE public.plat_requests FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.plat_requests TO authenticated;
GRANT ALL ON TABLE public.plat_requests TO service_role;