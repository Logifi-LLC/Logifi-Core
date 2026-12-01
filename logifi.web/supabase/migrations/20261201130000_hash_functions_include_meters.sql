-- Include meters in the two hash helpers the meters migration did not replace.
--
-- 20261201120000_log_entries_meters.sql updated build_entry_hash_text,
-- update_entry_with_revision_and_hash, and validate_entry_integrity.
-- public.recompute_entry_hash(uuid) and public.update_entry_hash() still called
-- the 6-arg form, so p_meters defaulted to NULL and a row with meters hashed
-- differently from validate_entry_integrity.
--
-- update_entry_hash() is not attached to a trigger. compute_entry_hash_trigger
-- and b_compute_entry_hash_trigger were dropped in
-- 20240101000023_combine_revision_and_hash_triggers.sql and were not recreated.
-- Live INSERT/UPDATE hashing is entry_update_trigger ->
-- update_entry_with_revision_and_hash(), which already passes NEW.meters.
-- The function body is still replaced so a direct call cannot omit meters.
--
-- Definitions match 20240101000026_fix_function_search_path_security.sql except
-- the extra meters argument. No GRANT or REVOKE exists for either function in
-- the migrations; CREATE OR REPLACE leaves existing privileges in place.
-- search_path stays public, pg_catalog, pg_temp.

CREATE OR REPLACE FUNCTION public.update_entry_hash()
RETURNS TRIGGER AS $$
DECLARE
  hash_text TEXT;
  computed_hash TEXT;
BEGIN
  -- Build hash text using the consolidated helper function
  -- This ensures alphabetical key order and normalized JSONB
  hash_text := build_entry_hash_text(
    NEW.date,
    NEW.aircraft_make_model,
    NEW.registration,
    NEW.flight_time,
    NEW.performance,
    NEW.version,
    NEW.meters
  );

  -- Compute hash from the normalized text
  computed_hash := compute_entry_hash_from_text(hash_text);

  -- Store the computed hash in the row
  NEW.data_hash := computed_hash;

  -- Log what we hashed (for debugging) - only if trigger_hash_log table exists
  BEGIN
    INSERT INTO trigger_hash_log (entry_id, hash_text, computed_hash, version)
    VALUES (NEW.id, hash_text, computed_hash, NEW.version)
    ON CONFLICT DO NOTHING; -- Ignore if insert fails (e.g., table doesn't exist or duplicate)
  EXCEPTION WHEN OTHERS THEN
    -- Silently ignore logging errors - don't fail the trigger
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
  -- Fetch the entry
  SELECT * INTO entry_record FROM log_entries WHERE id = p_entry_id;

  -- Use the same consolidated logic as the trigger
  hash_text := build_entry_hash_text(
    entry_record.date,
    entry_record.aircraft_make_model,
    entry_record.registration,
    entry_record.flight_time,
    entry_record.performance,
    entry_record.version,
    entry_record.meters
  );

  -- Compute hash using the consolidated function
  computed_hash := compute_entry_hash_from_text(hash_text);

  -- Update the entry's hash
  UPDATE log_entries
  SET data_hash = computed_hash
  WHERE id = p_entry_id;

  RETURN computed_hash;
END;
$$ LANGUAGE plpgsql
SET search_path = public, pg_catalog, pg_temp;
