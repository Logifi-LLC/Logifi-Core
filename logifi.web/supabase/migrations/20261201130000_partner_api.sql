-- Partner import API. Additive only.
-- New partner_* tables are service-role only. Browser JWT has no table grants.
-- endorsements.import_external_id is the only change to an existing table.
-- Does not alter log_entries or fcv_flight_id.
-- Do not apply until Derek says so.

SET search_path TO public, pg_catalog, pg_temp;

-- ============================================================================
-- partner_apps
-- ============================================================================

CREATE TABLE public.partner_apps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  client_id TEXT NOT NULL,
  client_secret_hash TEXT NOT NULL,
  redirect_uris TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'disabled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT partner_apps_slug_unique UNIQUE (slug),
  CONSTRAINT partner_apps_client_id_unique UNIQUE (client_id),
  CONSTRAINT partner_apps_slug_format CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

COMMENT ON TABLE public.partner_apps IS
  'Confidential partner OAuth clients. client_secret_hash only. No plaintext secret.';

COMMENT ON COLUMN public.partner_apps.client_secret_hash IS
  'scrypt hash of the client secret. Never store or return the secret.';

ALTER TABLE public.partner_apps ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.partner_apps FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.partner_apps TO service_role;

CREATE TRIGGER update_partner_apps_updated_at
  BEFORE UPDATE ON public.partner_apps
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================================
-- partner_connections
-- ============================================================================

CREATE TABLE public.partner_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  partner_app_id UUID NOT NULL REFERENCES public.partner_apps(id),
  scope TEXT NOT NULL DEFAULT '',
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX partner_connections_active_user_app_unique
  ON public.partner_connections (user_id, partner_app_id)
  WHERE revoked_at IS NULL;

CREATE INDEX partner_connections_user_id_idx
  ON public.partner_connections (user_id);

CREATE INDEX partner_connections_partner_app_id_idx
  ON public.partner_connections (partner_app_id);

COMMENT ON TABLE public.partner_connections IS
  'Pilot grant to a partner app. user_id is the logbook owner. Service role only.';

ALTER TABLE public.partner_connections ENABLE ROW LEVEL SECURITY;

CREATE POLICY partner_connections_select_own
  ON public.partner_connections
  FOR SELECT
  USING ((select auth.uid()) = user_id);

REVOKE ALL ON TABLE public.partner_connections FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.partner_connections TO service_role;

-- ============================================================================
-- partner_authorization_codes
-- ============================================================================

CREATE TABLE public.partner_authorization_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id UUID NOT NULL REFERENCES public.partner_connections(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  code_challenge TEXT,
  CONSTRAINT partner_authorization_codes_code_hash_unique UNIQUE (code_hash)
);

CREATE INDEX partner_authorization_codes_connection_id_idx
  ON public.partner_authorization_codes (connection_id);

COMMENT ON TABLE public.partner_authorization_codes IS
  'One-time authorization codes. code_hash is SHA-256. Plaintext is never stored.';

ALTER TABLE public.partner_authorization_codes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.partner_authorization_codes FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.partner_authorization_codes TO service_role;

-- ============================================================================
-- partner_tokens
-- ============================================================================

CREATE TABLE public.partner_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id UUID NOT NULL REFERENCES public.partner_connections(id) ON DELETE CASCADE,
  token_type TEXT NOT NULL
    CHECK (token_type IN ('access', 'refresh')),
  token_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  replaced_by UUID REFERENCES public.partner_tokens(id) ON DELETE SET NULL,
  CONSTRAINT partner_tokens_token_hash_unique UNIQUE (token_hash)
);

CREATE INDEX partner_tokens_connection_id_idx
  ON public.partner_tokens (connection_id);

CREATE INDEX partner_tokens_replaced_by_idx
  ON public.partner_tokens (replaced_by);

COMMENT ON TABLE public.partner_tokens IS
  'Opaque access and refresh tokens. token_hash is SHA-256. Plaintext is never stored.';

ALTER TABLE public.partner_tokens ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.partner_tokens FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.partner_tokens TO service_role;

-- ============================================================================
-- partner_api_rate_buckets
-- ============================================================================

CREATE TABLE public.partner_api_rate_buckets (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  window_starts_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

COMMENT ON TABLE public.partner_api_rate_buckets IS
  'Fixed-window counters for the public partner API. Service role only.';

ALTER TABLE public.partner_api_rate_buckets ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.partner_api_rate_buckets FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.partner_api_rate_buckets TO service_role;

-- ============================================================================
-- partner_review_items
-- ============================================================================

CREATE TABLE public.partner_review_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  partner_app_id UUID NOT NULL REFERENCES public.partner_apps(id),
  connection_id UUID REFERENCES public.partner_connections(id) ON DELETE SET NULL,
  kind TEXT NOT NULL
    CHECK (kind IN ('heuristic_duplicate', 'partner_update')),
  external_id TEXT NOT NULL,
  existing_entry_id UUID REFERENCES public.log_entries(id) ON DELETE SET NULL,
  candidate_entry_ids UUID[] NOT NULL DEFAULT '{}',
  proposed_payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'keep_both', 'keep_mine', 'use_theirs')),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX partner_review_items_user_status_created_idx
  ON public.partner_review_items (user_id, status, created_at DESC);

CREATE INDEX partner_review_items_partner_app_id_idx
  ON public.partner_review_items (partner_app_id);

CREATE INDEX partner_review_items_connection_id_idx
  ON public.partner_review_items (connection_id);

CREATE INDEX partner_review_items_existing_entry_id_idx
  ON public.partner_review_items (existing_entry_id);

CREATE UNIQUE INDEX partner_review_items_pending_external_unique
  ON public.partner_review_items (user_id, partner_app_id, external_id, kind)
  WHERE status = 'pending';

COMMENT ON TABLE public.partner_review_items IS
  'Pilot review queue. Never auto-merged. Service role writes. No browser grants.';

ALTER TABLE public.partner_review_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY partner_review_items_select_own
  ON public.partner_review_items
  FOR SELECT
  USING ((select auth.uid()) = user_id);

REVOKE ALL ON TABLE public.partner_review_items FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.partner_review_items TO service_role;

CREATE TRIGGER update_partner_review_items_updated_at
  BEFORE UPDATE ON public.partner_review_items
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================================
-- endorsements.import_external_id
-- ============================================================================

ALTER TABLE public.endorsements
  ADD COLUMN IF NOT EXISTS import_external_id TEXT;

COMMENT ON COLUMN public.endorsements.import_external_id IS
  'Partner external id for an unsigned draft. Null for Logifi-native endorsements.';

CREATE UNIQUE INDEX endorsements_student_source_external_id_unique
  ON public.endorsements (student_id, import_source, import_external_id)
  WHERE import_source IS NOT NULL AND import_external_id IS NOT NULL;

-- Signed and imported rows stay immutable, including the new external id.
-- Body matches 20260827170000 plus import_external_id.

CREATE OR REPLACE FUNCTION public.protect_signed_endorsement()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_catalog, pg_temp
AS $$
BEGIN
  IF current_setting('logifi.allow_account_purge', true) = 'on' THEN
    NEW.updated_at := NOW();
    RETURN NEW;
  END IF;

  IF OLD.status IN ('signed', 'imported') THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.student_id IS DISTINCT FROM OLD.student_id
       OR NEW.instructor_id IS DISTINCT FROM OLD.instructor_id
       OR NEW.template_code IS DISTINCT FROM OLD.template_code
       OR NEW.regulation_refs IS DISTINCT FROM OLD.regulation_refs
       OR NEW.title IS DISTINCT FROM OLD.title
       OR NEW.body_template IS DISTINCT FROM OLD.body_template
       OR NEW.field_values IS DISTINCT FROM OLD.field_values
       OR NEW.rendered_body IS DISTINCT FROM OLD.rendered_body
       OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
       OR NEW.signed_at IS DISTINCT FROM OLD.signed_at
       OR NEW.signature_hash IS DISTINCT FROM OLD.signature_hash
       OR NEW.cfi_number IS DISTINCT FROM OLD.cfi_number
       OR NEW.cfi_expiration IS DISTINCT FROM OLD.cfi_expiration
       OR NEW.instructor_full_name IS DISTINCT FROM OLD.instructor_full_name
       OR NEW.is_imported IS DISTINCT FROM OLD.is_imported
       OR NEW.import_source IS DISTINCT FROM OLD.import_source
       OR NEW.import_external_id IS DISTINCT FROM OLD.import_external_id
       OR NEW.id IS DISTINCT FROM OLD.id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      IF OLD.status = 'imported'
         AND NEW.status = 'cancelled'
         AND NEW.student_id IS NOT DISTINCT FROM OLD.student_id
         AND NEW.instructor_id IS NOT DISTINCT FROM OLD.instructor_id
         AND NEW.template_code IS NOT DISTINCT FROM OLD.template_code
         AND NEW.regulation_refs IS NOT DISTINCT FROM OLD.regulation_refs
         AND NEW.title IS NOT DISTINCT FROM OLD.title
         AND NEW.body_template IS NOT DISTINCT FROM OLD.body_template
         AND NEW.field_values IS NOT DISTINCT FROM OLD.field_values
         AND NEW.rendered_body IS NOT DISTINCT FROM OLD.rendered_body
         AND NEW.expires_at IS NOT DISTINCT FROM OLD.expires_at
         AND NEW.signed_at IS NOT DISTINCT FROM OLD.signed_at
         AND NEW.signature_hash IS NOT DISTINCT FROM OLD.signature_hash
         AND NEW.cfi_number IS NOT DISTINCT FROM OLD.cfi_number
         AND NEW.cfi_expiration IS NOT DISTINCT FROM OLD.cfi_expiration
         AND NEW.instructor_full_name IS NOT DISTINCT FROM OLD.instructor_full_name
         AND NEW.is_imported IS NOT DISTINCT FROM OLD.is_imported
         AND NEW.import_source IS NOT DISTINCT FROM OLD.import_source
         AND NEW.import_external_id IS NOT DISTINCT FROM OLD.import_external_id
         AND NEW.id IS NOT DISTINCT FROM OLD.id
         AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at THEN
        NEW.updated_at := NOW();
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'signed or imported endorsements are immutable'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- Account deletion: drop this user's partner grants and review items.
-- Codes and tokens cascade from partner_connections.
-- Body matches 20261125120100 plus the partner deletes.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.purge_user_data_for_account_deletion(p_user_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, pg_temp
AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Only service_role may purge account data'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user id required';
  END IF;

  PERFORM set_config('logifi.allow_account_purge', 'on', true);

  DELETE FROM partner_review_items
  WHERE user_id = p_user_id;

  DELETE FROM partner_connections
  WHERE user_id = p_user_id;

  UPDATE log_entries
  SET
    signature_pending = false,
    pending_instructor_id = NULL
  WHERE pending_instructor_id = p_user_id;

  UPDATE entry_revisions
  SET created_by = NULL
  WHERE created_by = p_user_id;

  UPDATE flight_signatures
  SET signer_id = NULL
  WHERE signer_id = p_user_id
    AND log_entry_id NOT IN (SELECT id FROM log_entries WHERE user_id = p_user_id);

  DELETE FROM flight_signatures
  WHERE log_entry_id IN (SELECT id FROM log_entries WHERE user_id = p_user_id);

  UPDATE log_entries
  SET amends_entry_id = NULL
  WHERE user_id = p_user_id;

  DELETE FROM log_entries
  WHERE user_id = p_user_id;

  DELETE FROM audit_logs
  WHERE user_id = p_user_id
     OR (
       user_id IS NULL
       AND (
         old_data->>'user_id' = p_user_id::text
         OR new_data->>'user_id' = p_user_id::text
       )
     );

  DELETE FROM endorsements
  WHERE student_id = p_user_id;

  UPDATE endorsements
  SET instructor_id = NULL
  WHERE instructor_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_user_data_for_account_deletion(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.purge_user_data_for_account_deletion(UUID) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_user_data_for_account_deletion(UUID) TO service_role;

COMMENT ON FUNCTION public.purge_user_data_for_account_deletion(UUID) IS
  'Prepares user-owned / user-referenced data so auth.admin.deleteUser can succeed. Service role only. Includes partner connections and review items.';

-- ============================================================================
-- Atomic fixed-window counter. Read-then-write from the API would race.
-- Service role only. Keys are short server-built strings, never SQL.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.partner_api_rate_hit(
  p_bucket_key TEXT,
  p_window_seconds INTEGER,
  p_limit INTEGER
)
RETURNS TABLE (allowed BOOLEAN, retry_after INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_count INTEGER;
  v_expires TIMESTAMPTZ;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Only service_role may hit partner rate buckets'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_bucket_key IS NULL
     OR length(p_bucket_key) < 1
     OR length(p_bucket_key) > 200
     OR p_window_seconds < 1
     OR p_window_seconds > 86400
     OR p_limit < 1
     OR p_limit > 100000 THEN
    RAISE EXCEPTION 'invalid partner rate arguments';
  END IF;

  INSERT INTO public.partner_api_rate_buckets AS b (bucket_key, count, window_starts_at, expires_at)
  VALUES (p_bucket_key, 1, v_now, v_now + make_interval(secs => p_window_seconds))
  ON CONFLICT (bucket_key) DO UPDATE
  SET
    count = CASE
      WHEN b.expires_at <= v_now THEN 1
      ELSE LEAST(b.count + 1, p_limit + 1)
    END,
    window_starts_at = CASE
      WHEN b.expires_at <= v_now THEN v_now
      ELSE b.window_starts_at
    END,
    expires_at = CASE
      WHEN b.expires_at <= v_now THEN v_now + make_interval(secs => p_window_seconds)
      ELSE b.expires_at
    END
  RETURNING b.count, b.expires_at INTO v_count, v_expires;

  allowed := v_count <= p_limit;
  retry_after := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_expires - v_now)))::INTEGER);
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.partner_api_rate_hit(TEXT, INTEGER, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.partner_api_rate_hit(TEXT, INTEGER, INTEGER) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.partner_api_rate_hit(TEXT, INTEGER, INTEGER) TO service_role;

COMMENT ON FUNCTION public.partner_api_rate_hit(TEXT, INTEGER, INTEGER) IS
  'Atomic partner API rate counter. Service role only. Returns whether this hit is inside the limit.';
