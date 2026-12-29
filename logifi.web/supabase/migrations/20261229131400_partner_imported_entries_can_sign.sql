-- Partner lesson drafts are is_imported with import_source partner:*. Client
-- already treats them as signable; guest/QR RPCs must too.

CREATE OR REPLACE FUNCTION guest_sign_log_entry(
  p_entry_id UUID,
  p_guest_name TEXT,
  p_guest_certificate_number TEXT,
  p_guest_certificate_expiration DATE,
  p_drawn_signature_url TEXT,
  p_expected_data_hash TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_entry log_entries%ROWTYPE;
  v_name TEXT;
  v_cert TEXT;
  v_url TEXT;
  v_sig_id UUID;
  v_signature_hash TEXT;
  v_flight_data_hash TEXT;
  v_expected TEXT := nullif(trim(COALESCE(p_expected_data_hash, '')), '');
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  IF p_entry_id IS NULL THEN
    RAISE EXCEPTION 'entry id is required';
  END IF;

  v_name := trim(COALESCE(p_guest_name, ''));
  IF v_name = '' THEN
    RAISE EXCEPTION 'guest name is required';
  END IF;

  v_cert := trim(COALESCE(p_guest_certificate_number, ''));
  IF v_cert = '' THEN
    RAISE EXCEPTION 'certificate number is required';
  END IF;

  IF p_guest_certificate_expiration IS NULL THEN
    RAISE EXCEPTION 'certificate expiration is required';
  END IF;

  v_url := trim(COALESCE(p_drawn_signature_url, ''));
  IF v_url = '' THEN
    RAISE EXCEPTION 'drawn signature url is required';
  END IF;

  IF regexp_replace(v_url, '^flight-signatures/', '') NOT LIKE v_caller::text || '/%'
     OR position('..' IN v_url) > 0 THEN
    RAISE EXCEPTION 'drawn signature must be uploaded to your own folder';
  END IF;

  SELECT * INTO v_entry
  FROM log_entries
  WHERE id = p_entry_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'entry not found';
  END IF;

  IF v_entry.user_id <> v_caller THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  IF COALESCE(v_entry.is_imported, false)
     AND NOT (COALESCE(v_entry.import_source, '') LIKE 'partner:%') THEN
    RAISE EXCEPTION 'imported entries cannot be signed electronically';
  END IF;

  IF v_expected IS NOT NULL AND v_entry.data_hash IS DISTINCT FROM v_expected THEN
    RAISE EXCEPTION 'entry changed since review';
  END IF;

  IF v_entry.data_hash IS NULL OR length(trim(v_entry.data_hash)) = 0 THEN
    RAISE EXCEPTION 'entry is missing data_hash; sync and retry';
  END IF;

  IF EXISTS (
    SELECT 1 FROM flight_signatures fs WHERE fs.log_entry_id = p_entry_id
  ) THEN
    RAISE EXCEPTION 'entry is already signed';
  END IF;

  UPDATE log_entries
  SET
    signature_pending = false,
    pending_instructor_id = null,
    updated_at = NOW()
  WHERE id = p_entry_id;

  SELECT data_hash INTO v_flight_data_hash
  FROM log_entries
  WHERE id = p_entry_id;

  IF v_flight_data_hash IS NULL OR length(trim(v_flight_data_hash)) = 0 THEN
    RAISE EXCEPTION 'entry is missing data_hash; sync and retry';
  END IF;

  v_signature_hash := public.digest_text_hex(
    v_flight_data_hash || ':' || v_name || ':' || v_cert || ':' ||
      p_guest_certificate_expiration::text || ':' || extract(epoch FROM NOW())::text,
    'sha256'
  );

  INSERT INTO flight_signatures (
    log_entry_id,
    signer_id,
    flight_data_hash,
    signature_hash,
    drawn_signature_url,
    guest_name,
    guest_certificate_number,
    sign_method,
    signer_name,
    signer_certificate_number,
    signer_certificate_expiration
  ) VALUES (
    p_entry_id,
    NULL,
    v_flight_data_hash,
    v_signature_hash,
    v_url,
    v_name,
    v_cert,
    'guest_drawn',
    v_name,
    v_cert,
    p_guest_certificate_expiration
  )
  RETURNING id INTO v_sig_id;

  RETURN v_sig_id;
END;
$$;

REVOKE ALL ON FUNCTION guest_sign_log_entry(UUID, TEXT, TEXT, DATE, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION guest_sign_log_entry(UUID, TEXT, TEXT, DATE, TEXT, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION guest_sign_log_entry(UUID, TEXT, TEXT, DATE, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION guest_sign_log_entry_for_session(
  p_session_token TEXT,
  p_guest_name TEXT,
  p_guest_certificate_number TEXT,
  p_guest_certificate_expiration DATE,
  p_drawn_signature_url TEXT,
  p_expected_data_hash TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, pg_temp
AS $$
DECLARE
  v_session guest_sign_sessions%ROWTYPE;
  v_entry log_entries%ROWTYPE;
  v_name TEXT;
  v_cert TEXT;
  v_url TEXT;
  v_sig_id UUID;
  v_signature_hash TEXT;
  v_flight_data_hash TEXT;
  v_expected TEXT := nullif(trim(COALESCE(p_expected_data_hash, '')), '');
BEGIN
  v_name := trim(COALESCE(p_guest_name, ''));
  IF v_name = '' THEN
    RAISE EXCEPTION 'guest name is required';
  END IF;

  v_cert := trim(COALESCE(p_guest_certificate_number, ''));
  IF v_cert = '' THEN
    RAISE EXCEPTION 'certificate number is required';
  END IF;

  IF p_guest_certificate_expiration IS NULL THEN
    RAISE EXCEPTION 'certificate expiration is required';
  END IF;

  v_url := trim(COALESCE(p_drawn_signature_url, ''));
  IF v_url = '' THEN
    RAISE EXCEPTION 'drawn signature url is required';
  END IF;

  SELECT * INTO v_session
  FROM guest_sign_sessions
  WHERE token = trim(COALESCE(p_session_token, ''))
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'session not found';
  END IF;

  IF v_session.status <> 'pending' THEN
    RAISE EXCEPTION 'session is not pending';
  END IF;

  IF v_session.expires_at <= NOW() THEN
    UPDATE guest_sign_sessions
    SET status = 'expired'
    WHERE id = v_session.id;
    RAISE EXCEPTION 'session has expired';
  END IF;

  SELECT * INTO v_entry
  FROM log_entries
  WHERE id = v_session.log_entry_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'entry not found';
  END IF;

  IF v_entry.user_id <> v_session.user_id THEN
    RAISE EXCEPTION 'session entry mismatch';
  END IF;

  IF COALESCE(v_entry.is_imported, false)
     AND NOT (COALESCE(v_entry.import_source, '') LIKE 'partner:%') THEN
    RAISE EXCEPTION 'imported entries cannot be signed electronically';
  END IF;

  IF v_expected IS NOT NULL AND v_entry.data_hash IS DISTINCT FROM v_expected THEN
    RAISE EXCEPTION 'entry changed since review';
  END IF;

  IF v_entry.data_hash IS NULL OR length(trim(v_entry.data_hash)) = 0 THEN
    RAISE EXCEPTION 'entry is missing data_hash; sync and retry';
  END IF;

  IF EXISTS (
    SELECT 1 FROM flight_signatures fs WHERE fs.log_entry_id = v_entry.id
  ) THEN
    RAISE EXCEPTION 'entry is already signed';
  END IF;

  UPDATE log_entries
  SET
    signature_pending = false,
    pending_instructor_id = null,
    updated_at = NOW()
  WHERE id = v_entry.id;

  SELECT data_hash INTO v_flight_data_hash
  FROM log_entries
  WHERE id = v_entry.id;

  IF v_flight_data_hash IS NULL OR length(trim(v_flight_data_hash)) = 0 THEN
    RAISE EXCEPTION 'entry is missing data_hash; sync and retry';
  END IF;

  v_signature_hash := public.digest_text_hex(
    v_flight_data_hash || ':' || v_name || ':' || v_cert || ':' ||
      p_guest_certificate_expiration::text || ':' || extract(epoch FROM NOW())::text,
    'sha256'
  );

  INSERT INTO flight_signatures (
    log_entry_id,
    signer_id,
    flight_data_hash,
    signature_hash,
    drawn_signature_url,
    guest_name,
    guest_certificate_number,
    sign_method,
    signer_name,
    signer_certificate_number,
    signer_certificate_expiration
  ) VALUES (
    v_entry.id,
    NULL,
    v_flight_data_hash,
    v_signature_hash,
    v_url,
    v_name,
    v_cert,
    'guest_drawn',
    v_name,
    v_cert,
    p_guest_certificate_expiration
  )
  RETURNING id INTO v_sig_id;

  UPDATE guest_sign_sessions
  SET
    status = 'completed',
    completed_at = NOW()
  WHERE id = v_session.id;

  RETURN v_sig_id;
END;
$$;

REVOKE ALL ON FUNCTION guest_sign_log_entry_for_session(TEXT, TEXT, TEXT, DATE, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION guest_sign_log_entry_for_session(TEXT, TEXT, TEXT, DATE, TEXT, TEXT) FROM anon;
REVOKE ALL ON FUNCTION guest_sign_log_entry_for_session(TEXT, TEXT, TEXT, DATE, TEXT, TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION guest_sign_log_entry_for_session(TEXT, TEXT, TEXT, DATE, TEXT, TEXT) TO service_role;
