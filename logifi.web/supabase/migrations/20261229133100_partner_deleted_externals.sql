-- Remember deleted partner flights by import_source + external id so a later
-- partner push cannot recreate them. Also abort partner UPDATE when the stored
-- version no longer matches the pre-write read (pilot edit mid-push).
-- Service role only. Not applied from the app.

CREATE TABLE public.partner_deleted_externals (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  import_source TEXT NOT NULL,
  external_id TEXT NOT NULL,
  entry_id UUID NOT NULL,
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, import_source, external_id)
);

CREATE INDEX partner_deleted_externals_user_id_idx
  ON public.partner_deleted_externals (user_id);

COMMENT ON TABLE public.partner_deleted_externals IS
  'Tombstones for partner-imported log entries. UNIQUE(user_id, import_source, external_id).';

ALTER TABLE public.partner_deleted_externals ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.partner_deleted_externals FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.partner_deleted_externals TO service_role;

CREATE OR REPLACE FUNCTION public.remember_partner_deleted_external()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, pg_temp
AS $$
BEGIN
  IF OLD.fcv_flight_id IS NOT NULL AND OLD.fcv_flight_id <> '' THEN
    INSERT INTO public.partner_deleted_externals (user_id, import_source, external_id, entry_id, deleted_at)
    VALUES (OLD.user_id, OLD.import_source, OLD.fcv_flight_id, OLD.id, NOW())
    ON CONFLICT (user_id, import_source, external_id) DO UPDATE
      SET entry_id = EXCLUDED.entry_id,
          deleted_at = EXCLUDED.deleted_at;
  END IF;
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.remember_partner_deleted_external() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER remember_partner_deleted_externals
  AFTER DELETE ON public.log_entries
  FOR EACH ROW
  WHEN (OLD.import_source LIKE 'partner:%')
  EXECUTE FUNCTION public.remember_partner_deleted_external();

CREATE OR REPLACE FUNCTION public.partner_commit_log_entry(p_mode text, p_row jsonb)
RETURNS TABLE (id uuid, data_hash text, import_metadata jsonb, version integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_id uuid;
  v_user uuid;
  v_hash text;
  v_meta jsonb;
  v_version integer;
  v_expected integer;
BEGIN
  IF p_mode IS DISTINCT FROM 'insert' AND p_mode IS DISTINCT FROM 'update' THEN
    RAISE EXCEPTION 'partner_hash_unread' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_typeof(p_row) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'partner_hash_unread' USING ERRCODE = 'P0001';
  END IF;

  v_id := NULLIF(p_row->>'id', '')::uuid;
  v_user := NULLIF(p_row->>'user_id', '')::uuid;
  IF v_id IS NULL OR v_user IS NULL THEN
    RAISE EXCEPTION 'partner_hash_unread' USING ERRCODE = 'P0001';
  END IF;

  PERFORM set_config('logifi.partner_hash_stamp', 'pending', true);

  IF p_mode = 'insert'
     AND NULLIF(p_row->>'fcv_flight_id', '') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.partner_deleted_externals d
       WHERE d.user_id = v_user
         AND d.import_source = COALESCE(p_row->>'import_source', '')
         AND d.external_id = p_row->>'fcv_flight_id'
     ) THEN
    RAISE EXCEPTION 'partner_deleted' USING ERRCODE = 'P0001';
  END IF;

  IF p_mode = 'insert' THEN
    INSERT INTO public.log_entries (
      id,
      user_id,
      date,
      role,
      aircraft_category_class,
      category_class_time,
      aircraft_make_model,
      registration,
      flight_number,
      departure,
      destination,
      route,
      training_elements,
      training_instructor,
      instructor_certificate,
      pic_name,
      sic_name,
      flight_conditions,
      tags,
      remarks,
      flight_time,
      performance,
      oooi,
      meters,
      original_entry_date,
      import_source,
      fcv_flight_id,
      import_batch_id,
      import_metadata,
      is_imported,
      signature_pending,
      pending_instructor_id,
      is_void,
      flagged,
      logbook_type
    ) VALUES (
      v_id,
      v_user,
      (p_row->>'date')::date,
      p_row->>'role',
      p_row->>'aircraft_category_class',
      CASE WHEN p_row->>'category_class_time' IS NULL THEN NULL ELSE (p_row->>'category_class_time')::numeric END,
      p_row->>'aircraft_make_model',
      p_row->>'registration',
      p_row->>'flight_number',
      p_row->>'departure',
      p_row->>'destination',
      p_row->>'route',
      p_row->>'training_elements',
      p_row->>'training_instructor',
      p_row->>'instructor_certificate',
      p_row->>'pic_name',
      p_row->>'sic_name',
      CASE
        WHEN jsonb_typeof(p_row->'flight_conditions') = 'array'
        THEN ARRAY(SELECT jsonb_array_elements_text(p_row->'flight_conditions'))
        ELSE '{}'::text[]
      END,
      CASE
        WHEN jsonb_typeof(p_row->'tags') = 'array'
        THEN ARRAY(SELECT jsonb_array_elements_text(p_row->'tags'))
        ELSE '{}'::text[]
      END,
      p_row->>'remarks',
      COALESCE(CASE WHEN p_row->'flight_time' = 'null'::jsonb THEN NULL ELSE p_row->'flight_time' END, '{}'::jsonb),
      COALESCE(CASE WHEN p_row->'performance' = 'null'::jsonb THEN NULL ELSE p_row->'performance' END, '{}'::jsonb),
      CASE WHEN p_row->'oooi' IS NULL OR p_row->'oooi' = 'null'::jsonb THEN NULL ELSE p_row->'oooi' END,
      CASE WHEN p_row->'meters' IS NULL OR p_row->'meters' = 'null'::jsonb THEN NULL ELSE p_row->'meters' END,
      NULLIF(p_row->>'original_entry_date', '')::timestamptz,
      p_row->>'import_source',
      p_row->>'fcv_flight_id',
      NULLIF(p_row->>'import_batch_id', '')::uuid,
      CASE WHEN p_row->'import_metadata' IS NULL OR p_row->'import_metadata' = 'null'::jsonb THEN NULL ELSE p_row->'import_metadata' END,
      COALESCE((p_row->>'is_imported')::boolean, true),
      COALESCE((p_row->>'signature_pending')::boolean, false),
      NULLIF(p_row->>'pending_instructor_id', '')::uuid,
      COALESCE((p_row->>'is_void')::boolean, false),
      false,
      COALESCE(NULLIF(p_row->>'logbook_type', ''), 'flight')
    )
    RETURNING log_entries.id, log_entries.data_hash, log_entries.import_metadata, log_entries.version
    INTO v_id, v_hash, v_meta, v_version;
  ELSE
    v_expected := NULLIF(p_row->>'expected_version', '')::integer;
    IF v_expected IS NULL THEN
      RAISE EXCEPTION 'partner_pilot_edited' USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.log_entries SET
      date = (p_row->>'date')::date,
      role = p_row->>'role',
      aircraft_category_class = p_row->>'aircraft_category_class',
      category_class_time = CASE WHEN p_row->>'category_class_time' IS NULL THEN NULL ELSE (p_row->>'category_class_time')::numeric END,
      aircraft_make_model = p_row->>'aircraft_make_model',
      registration = p_row->>'registration',
      flight_number = p_row->>'flight_number',
      departure = p_row->>'departure',
      destination = p_row->>'destination',
      route = p_row->>'route',
      training_elements = p_row->>'training_elements',
      training_instructor = p_row->>'training_instructor',
      instructor_certificate = p_row->>'instructor_certificate',
      pic_name = p_row->>'pic_name',
      sic_name = p_row->>'sic_name',
      flight_conditions = CASE
        WHEN jsonb_typeof(p_row->'flight_conditions') = 'array'
        THEN ARRAY(SELECT jsonb_array_elements_text(p_row->'flight_conditions'))
        ELSE '{}'::text[]
      END,
      tags = CASE
        WHEN jsonb_typeof(p_row->'tags') = 'array'
        THEN ARRAY(SELECT jsonb_array_elements_text(p_row->'tags'))
        ELSE '{}'::text[]
      END,
      remarks = p_row->>'remarks',
      flight_time = COALESCE(CASE WHEN p_row->'flight_time' = 'null'::jsonb THEN NULL ELSE p_row->'flight_time' END, '{}'::jsonb),
      performance = COALESCE(CASE WHEN p_row->'performance' = 'null'::jsonb THEN NULL ELSE p_row->'performance' END, '{}'::jsonb),
      oooi = CASE WHEN p_row->'oooi' IS NULL OR p_row->'oooi' = 'null'::jsonb THEN NULL ELSE p_row->'oooi' END,
      meters = CASE WHEN p_row->'meters' IS NULL OR p_row->'meters' = 'null'::jsonb THEN NULL ELSE p_row->'meters' END,
      original_entry_date = NULLIF(p_row->>'original_entry_date', '')::timestamptz,
      import_source = p_row->>'import_source',
      fcv_flight_id = p_row->>'fcv_flight_id',
      import_batch_id = NULLIF(p_row->>'import_batch_id', '')::uuid,
      import_metadata = CASE WHEN p_row->'import_metadata' IS NULL OR p_row->'import_metadata' = 'null'::jsonb THEN NULL ELSE p_row->'import_metadata' END,
      is_imported = COALESCE((p_row->>'is_imported')::boolean, true),
      signature_pending = COALESCE((p_row->>'signature_pending')::boolean, false),
      pending_instructor_id = NULLIF(p_row->>'pending_instructor_id', '')::uuid,
      is_void = COALESCE((p_row->>'is_void')::boolean, false),
      flagged = false,
      logbook_type = COALESCE(NULLIF(p_row->>'logbook_type', ''), 'flight')
    WHERE log_entries.id = v_id
      AND log_entries.user_id = v_user
      AND log_entries.version = v_expected
    RETURNING log_entries.id, log_entries.data_hash, log_entries.import_metadata, log_entries.version
    INTO v_id, v_hash, v_meta, v_version;

    IF NOT FOUND THEN
      IF EXISTS (
        SELECT 1 FROM public.log_entries
        WHERE log_entries.id = v_id AND log_entries.user_id = v_user
      ) THEN
        RAISE EXCEPTION 'partner_pilot_edited' USING ERRCODE = 'P0001';
      END IF;
      RAISE EXCEPTION 'partner_hash_unread' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  PERFORM set_config('logifi.partner_hash_stamp', '', true);

  IF v_hash IS NULL OR v_hash = '' OR v_meta->>'last_partner_data_hash' IS DISTINCT FROM v_hash THEN
    RAISE EXCEPTION 'partner_hash_unread' USING ERRCODE = 'P0001';
  END IF;

  RETURN QUERY SELECT v_id, v_hash, v_meta, v_version;
END;
$$;

REVOKE ALL ON FUNCTION public.partner_commit_log_entry(text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.partner_commit_log_entry(text, jsonb) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.partner_commit_log_entry(text, jsonb) TO service_role;

COMMENT ON FUNCTION public.partner_commit_log_entry(text, jsonb) IS
  'Service-role partner insert/update. UPDATE requires expected_version in p_row and aborts when the stored version differs.';
