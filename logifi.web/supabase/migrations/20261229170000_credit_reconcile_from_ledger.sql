-- GET /balance must not sum credit_transactions in JS (PostgREST max-rows 1000)
-- and then write user_profiles.credits unlocked. Lock the same profile row as
-- service_apply_credit_delta, SUM(amount) in SQL, and write only if needed.

CREATE OR REPLACE FUNCTION service_reconcile_credits_from_ledger(p_user_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, pg_temp
AS $$
DECLARE
  v_sum INTEGER;
  v_new INTEGER;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Only service_role may change credits balance'
      USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user id is required'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO user_profiles (id, credits)
  VALUES (p_user_id, 0)
  ON CONFLICT (id) DO NOTHING;

  PERFORM 1 FROM user_profiles WHERE id = p_user_id FOR UPDATE;

  SELECT COALESCE(SUM(amount), 0)::integer
  INTO v_sum
  FROM credit_transactions
  WHERE user_id = p_user_id;

  UPDATE user_profiles
  SET
    credits = v_sum,
    updated_at = NOW()
  WHERE id = p_user_id
    AND credits IS DISTINCT FROM v_sum
  RETURNING credits INTO v_new;

  IF v_new IS NULL THEN
    SELECT credits INTO v_new FROM user_profiles WHERE id = p_user_id;
  END IF;

  RETURN COALESCE(v_new, v_sum);
END;
$$;

REVOKE ALL ON FUNCTION service_reconcile_credits_from_ledger(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION service_reconcile_credits_from_ledger(UUID) TO service_role;

COMMENT ON FUNCTION service_reconcile_credits_from_ledger(UUID) IS
  'Lock profile, SUM(credit_transactions.amount), write credits if different; service_role only.';
