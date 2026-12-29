-- Atomic credit ledger: lock profile, apply delta, insert credit_transactions in one transaction.
-- Replaces the previous increment-then-insert race that let GET /balance overwrite purchases
-- with a stale balance_after from a concurrent scan.

CREATE OR REPLACE FUNCTION service_apply_credit_delta(
  p_user_id UUID,
  p_delta INTEGER,
  p_type TEXT,
  p_description TEXT DEFAULT NULL,
  p_spread_id UUID DEFAULT NULL,
  p_payment_method TEXT DEFAULT NULL,
  p_reference_id TEXT DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, pg_temp
AS $$
DECLARE
  v_new_balance INTEGER;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Only service_role may change credits balance'
      USING ERRCODE = '42501';
  END IF;

  IF p_delta IS NULL OR p_delta = 0 THEN
    RAISE EXCEPTION 'delta must be a non-zero integer'
      USING ERRCODE = '22023';
  END IF;

  IF p_type IS NULL OR p_type NOT IN ('purchase', 'scan', 'admin', 'refund') THEN
    RAISE EXCEPTION 'invalid credit transaction type'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO user_profiles (id, credits)
  VALUES (p_user_id, 0)
  ON CONFLICT (id) DO NOTHING;

  PERFORM 1 FROM user_profiles WHERE id = p_user_id FOR UPDATE;

  UPDATE user_profiles
  SET
    credits = credits + p_delta,
    updated_at = NOW()
  WHERE id = p_user_id
    AND credits + p_delta >= 0
  RETURNING credits INTO v_new_balance;

  IF v_new_balance IS NULL THEN
    RAISE EXCEPTION 'Insufficient credits or user profile missing'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO credit_transactions (
    user_id,
    amount,
    balance_after,
    type,
    description,
    spread_id,
    payment_method,
    reference_id
  )
  VALUES (
    p_user_id,
    p_delta,
    v_new_balance,
    p_type,
    p_description,
    p_spread_id,
    p_payment_method,
    p_reference_id
  );

  RETURN v_new_balance;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Credit reference already granted'
      USING ERRCODE = '23505';
END;
$$;

REVOKE ALL ON FUNCTION service_apply_credit_delta(UUID, INTEGER, TEXT, TEXT, UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION service_apply_credit_delta(UUID, INTEGER, TEXT, TEXT, UUID, TEXT, TEXT) TO service_role;

COMMENT ON FUNCTION service_apply_credit_delta(UUID, INTEGER, TEXT, TEXT, UUID, TEXT, TEXT) IS
  'Lock profile, apply credits delta, insert ledger row; service_role only. Unique reference_id is a no-op grant (SQLSTATE 23505).';
