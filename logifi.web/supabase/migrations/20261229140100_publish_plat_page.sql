-- Atomic Plat publish: lock the page, insert its flights, mark imported.
-- A second concurrent or retry call sees imported (or existing rows) and does not duplicate.

SET search_path = public, pg_catalog, pg_temp;

CREATE OR REPLACE FUNCTION public.publish_plat_page(
  p_page_id uuid,
  p_batch_id uuid,
  p_entries jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, pg_temp
AS $$
DECLARE
  v_status text;
  v_user uuid;
  v_existing integer;
  v_inserted integer := 0;
  rec jsonb;
BEGIN
  IF p_entries IS NULL OR jsonb_typeof(p_entries) <> 'array' THEN
    RAISE EXCEPTION 'invalid_entries';
  END IF;

  SELECT status, user_id INTO v_status, v_user
  FROM public.plat_pages
  WHERE id = p_page_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'page_not_found';
  END IF;

  SELECT count(*)::integer INTO v_existing
  FROM public.log_entries
  WHERE plat_page_id = p_page_id;

  IF v_status = 'imported' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'alreadyImported', true,
      'importedEntries', v_existing
    );
  END IF;

  IF v_status <> 'approved' THEN
    RAISE EXCEPTION 'page_not_approved';
  END IF;

  IF v_existing > 0 THEN
    UPDATE public.plat_pages
    SET status = 'imported', import_batch_id = p_batch_id
    WHERE id = p_page_id;
    RETURN jsonb_build_object(
      'ok', true,
      'alreadyImported', true,
      'importedEntries', v_existing
    );
  END IF;

  FOR rec IN SELECT value FROM jsonb_array_elements(p_entries)
  LOOP
    INSERT INTO public.log_entries (
      user_id,
      date,
      role,
      aircraft_category_class,
      category_class_time,
      aircraft_make_model,
      registration,
      departure,
      destination,
      route,
      flight_number,
      training_elements,
      training_instructor,
      remarks,
      flight_time,
      performance,
      flight_conditions,
      tags,
      logbook_type,
      is_turbine,
      is_complex,
      is_imported,
      import_source,
      import_batch_id,
      is_plat,
      plat_page_id,
      import_metadata
    ) VALUES (
      v_user,
      (rec->>'date')::date,
      COALESCE(NULLIF(rec->>'role', ''), 'PIC'),
      rec->>'aircraft_category_class',
      CASE
        WHEN rec->'category_class_time' IS NULL OR rec->>'category_class_time' IN ('', 'null') THEN NULL
        ELSE (rec->>'category_class_time')::numeric
      END,
      rec->>'aircraft_make_model',
      rec->>'registration',
      rec->>'departure',
      rec->>'destination',
      NULLIF(rec->>'route', ''),
      NULLIF(rec->>'flight_number', ''),
      NULLIF(rec->>'training_elements', ''),
      NULLIF(rec->>'training_instructor', ''),
      NULLIF(rec->>'remarks', ''),
      COALESCE(rec->'flight_time', '{}'::jsonb),
      COALESCE(rec->'performance', '{}'::jsonb),
      COALESCE(
        ARRAY(SELECT jsonb_array_elements_text(COALESCE(rec->'flight_conditions', '[]'::jsonb))),
        ARRAY[]::text[]
      ),
      COALESCE(
        ARRAY(SELECT jsonb_array_elements_text(COALESCE(rec->'tags', '[]'::jsonb))),
        ARRAY[]::text[]
      ),
      NULLIF(rec->>'logbook_type', ''),
      CASE rec->>'is_turbine' WHEN 'true' THEN true WHEN 'false' THEN false ELSE NULL END,
      CASE rec->>'is_complex' WHEN 'true' THEN true WHEN 'false' THEN false ELSE NULL END,
      true,
      'plat',
      p_batch_id,
      true,
      p_page_id,
      COALESCE(
        rec->'import_metadata',
        jsonb_build_object('source', 'plat', 'plat_page_id', p_page_id::text)
      )
    );
    v_inserted := v_inserted + 1;
  END LOOP;

  UPDATE public.plat_pages
  SET status = 'imported', import_batch_id = p_batch_id
  WHERE id = p_page_id;

  RETURN jsonb_build_object(
    'ok', true,
    'alreadyImported', false,
    'importedEntries', v_inserted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.publish_plat_page(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_plat_page(uuid, uuid, jsonb) TO service_role;
