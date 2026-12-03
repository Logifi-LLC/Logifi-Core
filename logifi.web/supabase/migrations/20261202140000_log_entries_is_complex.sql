-- Nullable complex override on log_entries.
-- Apply after 20261202130000_log_entries_is_turbine.sql. Do not edit that file.
-- This replaces the hash helpers again: is_turbine and the partner baseline
-- copy stay, and is_complex is included only when it is not null.
-- partner_commit_log_entry is not replaced.
--
-- NULL means auto and is omitted from the entry hash, so a row whose
-- is_complex is null keeps the current hash text.
-- true/false is included alphabetically before is_turbine.
--
-- No new table. The new column inherits log_entries RLS and table grants.

ALTER TABLE public.log_entries
  ADD COLUMN IF NOT EXISTS is_complex BOOLEAN;

COMMENT ON COLUMN public.log_entries.is_complex IS
  'Complex override. NULL = auto (aircraft type, else a Complex tag).';

CREATE OR REPLACE FUNCTION public.build_entry_hash_text(
  p_date DATE,
  p_aircraft_make_model TEXT,
  p_registration TEXT,
  p_flight_time JSONB,
  p_performance JSONB,
  p_version INTEGER,
  p_meters JSONB DEFAULT NULL,
  p_is_turbine BOOLEAN DEFAULT NULL,
  p_is_complex BOOLEAN DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_catalog, pg_temp
AS $$
DECLARE
  flight_time_text TEXT;
  performance_text TEXT;
  meters_text TEXT;
  extra TEXT := '';
  result_text TEXT;
  has_meters BOOLEAN;
BEGIN
  flight_time_text := COALESCE(p_flight_time::text, 'null');
  performance_text := COALESCE(p_performance::text, 'null');

  flight_time_text := regexp_replace(
    regexp_replace(flight_time_text, ': ', ':', 'g'),
    ', ', ',', 'g'
  );
  performance_text := regexp_replace(
    regexp_replace(performance_text, ': ', ':', 'g'),
    ', ', ',', 'g'
  );

  has_meters := p_meters IS NOT NULL AND p_meters <> 'null'::jsonb;

  -- Only a real override changes the canonical text. NULL is_complex stays
  -- byte-identical to the turbine-era hash (and to earlier hashes when
  -- is_turbine and meters are also null).
  IF p_is_complex IS NOT NULL THEN
    extra := extra || format(',"is_complex":%s', to_json(p_is_complex)::text);
  END IF;

  IF p_is_turbine IS NOT NULL THEN
    extra := extra || format(',"is_turbine":%s', to_json(p_is_turbine)::text);
  END IF;

  IF has_meters THEN
    meters_text := p_meters::text;
    meters_text := regexp_replace(
      regexp_replace(meters_text, ': ', ':', 'g'),
      ', ', ',', 'g'
    );
    extra := extra || format(',"meters":%s', meters_text);
  END IF;

  result_text := format(
    '{"aircraft_make_model":%s,"date":%s,"flight_time":%s%s,"performance":%s,"registration":%s,"version":%s}',
    to_json(COALESCE(p_aircraft_make_model, ''))::text,
    to_json(COALESCE(p_date::text, ''))::text,
    flight_time_text,
    extra,
    performance_text,
    to_json(COALESCE(p_registration, ''))::text,
    to_json(COALESCE(p_version, 0))::text
  );

  RETURN result_text;
END;
$$;

-- Drop the live 8-arg overload so calls use the new default for is_complex.
DROP FUNCTION IF EXISTS public.build_entry_hash_text(DATE, TEXT, TEXT, JSONB, JSONB, INTEGER, JSONB, BOOLEAN);

CREATE OR REPLACE FUNCTION public.update_entry_with_revision_and_hash()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, pg_temp
AS $$
DECLARE
  hash_text TEXT;
  computed_hash TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    INSERT INTO entry_revisions (entry_id, version, entry_data, data_hash, created_by, reason)
    VALUES (
      OLD.id,
      OLD.version,
      to_jsonb(OLD),
      OLD.data_hash,
      OLD.user_id,
      'Automatic revision before update'
    )
    ON CONFLICT (entry_id, version) DO NOTHING;

    NEW.version := OLD.version + 1;
  END IF;

  IF TG_OP = 'INSERT' AND NEW.version IS NULL THEN
    NEW.version := 1;
  END IF;

  hash_text := public.build_entry_hash_text(
    NEW.date,
    NEW.aircraft_make_model,
    NEW.registration,
    NEW.flight_time,
    NEW.performance,
    NEW.version,
    NEW.meters,
    NEW.is_turbine,
    NEW.is_complex
  );

  computed_hash := public.compute_entry_hash_from_text(hash_text);
  NEW.data_hash := computed_hash;

  -- Same gate as 20261202120000_partner_hash_stamp.sql. A pilot edit cannot
  -- refresh the partner baseline by writing import_metadata.
  IF current_setting('logifi.partner_hash_stamp', true) = 'pending' THEN
    IF computed_hash IS NULL OR computed_hash = '' THEN
      RAISE EXCEPTION 'partner_hash_unread' USING ERRCODE = 'P0001';
    END IF;
    NEW.import_metadata :=
      (COALESCE(NEW.import_metadata, '{}'::jsonb) - 'partner_hash_stamp')
      || jsonb_build_object('last_partner_data_hash', computed_hash);
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.update_entry_with_revision_and_hash() IS
  'BEFORE INSERT/UPDATE on log_entries. Writes entry_revisions as definer so clients have no INSERT. Hash includes is_turbine and is_complex only when not null. Partner commits copy the computed hash into import_metadata.';

REVOKE ALL ON FUNCTION public.update_entry_with_revision_and_hash() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.validate_entry_integrity(entry_uuid UUID)
RETURNS TABLE (
  is_valid BOOLEAN,
  current_hash TEXT,
  computed_hash TEXT
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_catalog, pg_temp
AS $$
DECLARE
  entry_record public.log_entries%ROWTYPE;
  hash_text TEXT;
  computed TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  SELECT * INTO entry_record
  FROM public.log_entries
  WHERE id = entry_uuid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  hash_text := public.build_entry_hash_text(
    entry_record.date,
    entry_record.aircraft_make_model,
    entry_record.registration,
    entry_record.flight_time,
    entry_record.performance,
    entry_record.version,
    entry_record.meters,
    entry_record.is_turbine,
    entry_record.is_complex
  );

  computed := public.compute_entry_hash_from_text(hash_text);

  RETURN QUERY
  SELECT
    (entry_record.data_hash = computed) AS is_valid,
    entry_record.data_hash AS current_hash,
    computed AS computed_hash;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.validate_entry_integrity(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_entry_integrity(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_entry_hash()
RETURNS TRIGGER AS $$
DECLARE
  hash_text TEXT;
  computed_hash TEXT;
BEGIN
  hash_text := build_entry_hash_text(
    NEW.date,
    NEW.aircraft_make_model,
    NEW.registration,
    NEW.flight_time,
    NEW.performance,
    NEW.version,
    NEW.meters,
    NEW.is_turbine,
    NEW.is_complex
  );

  computed_hash := compute_entry_hash_from_text(hash_text);
  NEW.data_hash := computed_hash;

  BEGIN
    INSERT INTO trigger_hash_log (entry_id, hash_text, computed_hash, version)
    VALUES (NEW.id, hash_text, computed_hash, NEW.version)
    ON CONFLICT DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql
SET search_path = public, pg_catalog, pg_temp;

CREATE OR REPLACE FUNCTION public.recompute_entry_hash(p_entry_id UUID)
RETURNS TEXT AS $$
DECLARE
  entry_record log_entries%ROWTYPE;
  hash_text TEXT;
  computed_hash TEXT;
BEGIN
  SELECT * INTO entry_record FROM log_entries WHERE id = p_entry_id;

  hash_text := build_entry_hash_text(
    entry_record.date,
    entry_record.aircraft_make_model,
    entry_record.registration,
    entry_record.flight_time,
    entry_record.performance,
    entry_record.version,
    entry_record.meters,
    entry_record.is_turbine,
    entry_record.is_complex
  );

  computed_hash := compute_entry_hash_from_text(hash_text);

  UPDATE log_entries
  SET data_hash = computed_hash
  WHERE id = p_entry_id;

  RETURN computed_hash;
END;
$$ LANGUAGE plpgsql
SET search_path = public, pg_catalog, pg_temp;

-- Revision restore copies the override. A revision from before this column
-- has no key, which restores as NULL (auto).

CREATE OR REPLACE FUNCTION public.restore_log_entry_revision(
  p_entry_id UUID,
  p_version INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_owner_id UUID;
  v_entry_data JSONB;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  IF p_entry_id IS NULL OR p_version IS NULL THEN
    RAISE EXCEPTION 'entry id and version are required';
  END IF;

  SELECT le.user_id INTO v_owner_id
  FROM log_entries le
  WHERE le.id = p_entry_id;

  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'entry not found';
  END IF;

  IF v_owner_id <> v_user_id THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  IF EXISTS (
    SELECT 1 FROM flight_signatures fs WHERE fs.log_entry_id = p_entry_id
  ) THEN
    RAISE EXCEPTION 'Signed log entries cannot be restored; use amend or void instead';
  END IF;

  SELECT er.entry_data INTO v_entry_data
  FROM entry_revisions er
  JOIN log_entries le ON le.id = er.entry_id
  WHERE er.entry_id = p_entry_id
    AND er.version = p_version
    AND le.user_id = v_user_id;

  IF v_entry_data IS NULL THEN
    RAISE EXCEPTION 'revision not found';
  END IF;

  IF (v_entry_data->>'user_id') IS DISTINCT FROM v_user_id::text THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  PERFORM set_config('logifi.restoring_revision', '1', true);
  PERFORM set_config('logifi.restore_version', p_version::text, true);

  UPDATE log_entries
  SET
    date = (v_entry_data->>'date')::date,
    role = v_entry_data->>'role',
    aircraft_category_class = v_entry_data->>'aircraft_category_class',
    category_class_time = CASE
      WHEN v_entry_data ? 'category_class_time' AND v_entry_data->>'category_class_time' IS NOT NULL
        THEN (v_entry_data->>'category_class_time')::numeric
      ELSE NULL
    END,
    aircraft_make_model = v_entry_data->>'aircraft_make_model',
    registration = v_entry_data->>'registration',
    flight_number = v_entry_data->>'flight_number',
    departure = v_entry_data->>'departure',
    destination = v_entry_data->>'destination',
    route = v_entry_data->>'route',
    training_elements = v_entry_data->>'training_elements',
    training_instructor = v_entry_data->>'training_instructor',
    instructor_certificate = v_entry_data->>'instructor_certificate',
    pic_name = v_entry_data->>'pic_name',
    sic_name = v_entry_data->>'sic_name',
    flight_conditions = CASE
      WHEN jsonb_typeof(v_entry_data->'flight_conditions') = 'array'
        THEN ARRAY(SELECT jsonb_array_elements_text(v_entry_data->'flight_conditions'))
      ELSE ARRAY[]::TEXT[]
    END,
    remarks = v_entry_data->>'remarks',
    flight_time = COALESCE(v_entry_data->'flight_time', '{}'::jsonb),
    performance = COALESCE(v_entry_data->'performance', '{}'::jsonb),
    oooi = v_entry_data->'oooi',
    meters = v_entry_data->'meters',
    is_turbine = CASE
      WHEN jsonb_typeof(v_entry_data->'is_turbine') = 'boolean'
        THEN (v_entry_data->>'is_turbine')::boolean
      ELSE NULL
    END,
    is_complex = CASE
      WHEN jsonb_typeof(v_entry_data->'is_complex') = 'boolean'
        THEN (v_entry_data->>'is_complex')::boolean
      ELSE NULL
    END,
    flagged = COALESCE((v_entry_data->>'flagged')::boolean, false),
    is_imported = COALESCE((v_entry_data->>'is_imported')::boolean, false),
    import_source = v_entry_data->>'import_source',
    import_batch_id = CASE
      WHEN v_entry_data->>'import_batch_id' IS NOT NULL
        THEN (v_entry_data->>'import_batch_id')::uuid
      ELSE NULL
    END,
    original_entry_date = CASE
      WHEN v_entry_data->>'original_entry_date' IS NOT NULL
        THEN (v_entry_data->>'original_entry_date')::date
      ELSE NULL
    END,
    import_metadata = CASE
      WHEN v_entry_data ? 'import_metadata' THEN v_entry_data->'import_metadata'
      ELSE NULL
    END
  WHERE id = p_entry_id
    AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'entry not found';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.restore_log_entry_revision(UUID, INTEGER) IS
  'Restores an unsigned log entry to a prior revision owned by auth.uid(). Signed entries stay immutable.';

GRANT EXECUTE ON FUNCTION public.restore_log_entry_revision(UUID, INTEGER) TO authenticated;
