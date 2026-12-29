-- sign_endorsement: require CFI identity (name, certificate, unexpired)
-- and lock the signing PIN after repeated failures. Does not change sign_log_entry.

SET search_path = public, extensions, pg_catalog, pg_temp;

ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS signing_pin_failed_attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS signing_pin_locked_until TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION sign_endorsement(
  p_endorsement_id UUID,
  p_pin TEXT,
  p_signed_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_row endorsements%ROWTYPE;
  v_pin_hash TEXT;
  v_pin TEXT := trim(COALESCE(p_pin, ''));
  v_cfi_number TEXT;
  v_cfi_expiration DATE;
  v_full_name TEXT;
  v_locked_until TIMESTAMPTZ;
  v_signature_hash TEXT;
  v_signed_at TIMESTAMPTZ;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'not authorized';
  END IF;
  IF p_endorsement_id IS NULL THEN
    RAISE EXCEPTION 'endorsement id is required';
  END IF;
  IF char_length(v_pin) < 4 OR char_length(v_pin) > 12 THEN
    RAISE EXCEPTION 'invalid PIN';
  END IF;

  SELECT * INTO v_row
  FROM endorsements
  WHERE id = p_endorsement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'endorsement not found';
  END IF;

  IF v_row.status = 'signed' THEN
    RETURN p_endorsement_id;
  END IF;

  IF v_row.status = 'imported' OR v_row.is_imported THEN
    RAISE EXCEPTION 'imported paper endorsements cannot be signed electronically';
  END IF;

  IF v_row.instructor_id IS NULL OR v_row.instructor_id <> v_caller THEN
    RAISE EXCEPTION 'only the assigned instructor can sign this endorsement';
  END IF;

  IF v_row.status NOT IN ('draft', 'pending') THEN
    RAISE EXCEPTION 'endorsement cannot be signed in status %', v_row.status;
  END IF;

  IF trim(COALESCE(v_row.rendered_body, '')) = '' THEN
    RAISE EXCEPTION 'rendered body is required before signing';
  END IF;

  IF NOT endorsement_active_relationship(v_row.student_id, v_caller) THEN
    RAISE EXCEPTION 'no active instructor relationship';
  END IF;

  SELECT up.signing_pin_hash, up.cfi_number, up.cfi_expiration, up.full_name, up.signing_pin_locked_until
  INTO v_pin_hash, v_cfi_number, v_cfi_expiration, v_full_name, v_locked_until
  FROM user_profiles up
  WHERE up.id = v_caller
    AND up.role IN ('INSTRUCTOR', 'DUAL');

  IF v_locked_until IS NOT NULL AND NOW() < v_locked_until THEN
    RAISE EXCEPTION 'signing PIN is locked';
  END IF;

  IF v_pin_hash IS NULL THEN
    RAISE EXCEPTION 'instructor has not set a signing PIN';
  END IF;

  IF extensions.crypt(v_pin, v_pin_hash) IS DISTINCT FROM v_pin_hash THEN
    UPDATE user_profiles
    SET
      signing_pin_failed_attempts = signing_pin_failed_attempts + 1,
      signing_pin_locked_until = CASE
        WHEN signing_pin_failed_attempts + 1 >= 5 THEN NOW() + interval '15 minutes'
        ELSE signing_pin_locked_until
      END
    WHERE id = v_caller;
    RAISE EXCEPTION 'invalid PIN';
  END IF;

  UPDATE user_profiles
  SET
    signing_pin_failed_attempts = 0,
    signing_pin_locked_until = NULL
  WHERE id = v_caller;

  v_full_name := nullif(trim(COALESCE(v_full_name, '')), '');
  v_cfi_number := nullif(trim(COALESCE(v_cfi_number, '')), '');

  IF v_full_name IS NULL THEN
    RAISE EXCEPTION 'instructor name is required before signing; add it in Pilot Profile';
  END IF;

  IF v_cfi_number IS NULL THEN
    RAISE EXCEPTION 'instructor certificate number is required before signing; add it in Pilot Profile';
  END IF;

  IF v_cfi_expiration IS NULL THEN
    RAISE EXCEPTION 'instructor certificate expiration is required before signing; add it in Pilot Profile';
  END IF;

  IF v_cfi_expiration < CURRENT_DATE THEN
    RAISE EXCEPTION 'instructor certificate is expired';
  END IF;

  v_signed_at := COALESCE(p_signed_at, NOW());
  IF v_signed_at < v_row.created_at - interval '1 minute' THEN
    RAISE EXCEPTION 'invalid signed_at';
  END IF;
  IF v_signed_at > NOW() + interval '5 minutes' THEN
    RAISE EXCEPTION 'invalid signed_at';
  END IF;

  v_signature_hash := public.digest_text_hex(
    v_row.rendered_body || ':' || v_caller::text || ':' || extract(epoch from v_signed_at)::text,
    'sha256'
  );

  UPDATE endorsements
  SET
    status = 'signed',
    signed_at = v_signed_at,
    signature_hash = v_signature_hash,
    cfi_number = v_cfi_number,
    cfi_expiration = v_cfi_expiration,
    instructor_full_name = v_full_name,
    updated_at = NOW()
  WHERE id = p_endorsement_id;

  RETURN p_endorsement_id;
END;
$$;

REVOKE ALL ON FUNCTION sign_endorsement(UUID, TEXT, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sign_endorsement(UUID, TEXT, TIMESTAMPTZ) TO authenticated;
