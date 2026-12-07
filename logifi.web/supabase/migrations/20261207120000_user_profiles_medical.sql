-- Pilot medical class and expiration. Additive columns on user_profiles.
-- Do not apply until Derek says so. Applied by hand, not by this change.
-- Existing RLS (auth.uid() = id, with CHECK on update) covers the new columns.
-- New columns are not auto-exposed to the Data API. Grants below are explicit.
-- anon gets nothing. authenticated can read and write its own row. service_role can read.

SET search_path TO public, pg_catalog, pg_temp;

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS medical_class TEXT,
  ADD COLUMN IF NOT EXISTS medical_expires_on DATE;

ALTER TABLE public.user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_medical_class_check;

ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_medical_class_check
  CHECK (medical_class IS NULL OR medical_class IN ('First', 'Second', 'Third', 'BasicMed'));

ALTER TABLE public.user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_medical_pair_check;

ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_medical_pair_check
  CHECK (
    (medical_class IS NULL AND medical_expires_on IS NULL)
    OR (medical_class IS NOT NULL AND medical_expires_on IS NOT NULL)
  );

COMMENT ON COLUMN public.user_profiles.medical_class IS
  'Pilot-entered medical class: First, Second, Third, or BasicMed. Not from the FAA registry.';

COMMENT ON COLUMN public.user_profiles.medical_expires_on IS
  'Pilot-entered medical expiration date. Pair with medical_class.';

REVOKE ALL (medical_class, medical_expires_on) ON TABLE public.user_profiles FROM PUBLIC, anon;

GRANT SELECT (medical_class, medical_expires_on),
      INSERT (medical_class, medical_expires_on),
      UPDATE (medical_class, medical_expires_on)
  ON TABLE public.user_profiles
  TO authenticated;

GRANT SELECT (medical_class, medical_expires_on)
  ON TABLE public.user_profiles
  TO service_role;
