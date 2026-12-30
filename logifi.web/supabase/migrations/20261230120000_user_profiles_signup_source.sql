-- Which product a pilot signed up from. Additive, nullable column on user_profiles.
-- Do not apply until Derek says so. Applied by hand, not by this change.
-- NULL means Logifi. Every account that exists before this column stays NULL.
-- Existing RLS (auth.uid() = id, with CHECK on update) covers the new column.
-- New columns are not auto-exposed to the Data API. Grants below are explicit.

SET search_path TO public, pg_catalog, pg_temp;

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS signup_source TEXT;

ALTER TABLE public.user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_signup_source_check;

ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_signup_source_check
  CHECK (signup_source IS NULL OR signup_source IN ('digifi', 'logifi'));

COMMENT ON COLUMN public.user_profiles.signup_source IS
  'Product the pilot signed up from: digifi or logifi. NULL means logifi. Set once at signup. Not an entitlement.';

REVOKE ALL (signup_source) ON TABLE public.user_profiles FROM PUBLIC, anon;

GRANT SELECT (signup_source), UPDATE (signup_source)
  ON TABLE public.user_profiles
  TO authenticated;

GRANT SELECT (signup_source)
  ON TABLE public.user_profiles
  TO service_role;
