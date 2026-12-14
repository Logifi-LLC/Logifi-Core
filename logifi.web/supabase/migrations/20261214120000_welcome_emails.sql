-- One-time welcome email idempotency marker (Nitro/service_role only).
SET search_path TO public, pg_catalog, pg_temp;

CREATE TABLE IF NOT EXISTS public.welcome_emails (
  user_id UUID PRIMARY KEY REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.welcome_emails IS
  'Marks welcome signup email sent; claim row before Resend send; service_role only';

ALTER TABLE public.welcome_emails ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.welcome_emails FROM PUBLIC;
REVOKE ALL ON TABLE public.welcome_emails FROM anon;
REVOKE ALL ON TABLE public.welcome_emails FROM authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.welcome_emails TO service_role;