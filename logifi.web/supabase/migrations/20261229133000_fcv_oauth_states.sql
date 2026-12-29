-- Single-use FC View OAuth states. HMAC still binds user_id; the nonce is
-- stored here so a connect link cannot be replayed after expiry or success.
-- Service role only. Not applied from the app.

CREATE TABLE public.fcv_oauth_states (
  nonce TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  native BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX fcv_oauth_states_expires_at_idx
  ON public.fcv_oauth_states (expires_at);

COMMENT ON TABLE public.fcv_oauth_states IS
  'One-time FC View OAuth nonces. Deleted on successful callback. Service role only.';

ALTER TABLE public.fcv_oauth_states ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.fcv_oauth_states FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.fcv_oauth_states TO service_role;
