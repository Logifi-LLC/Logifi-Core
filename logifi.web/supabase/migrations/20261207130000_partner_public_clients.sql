-- Public MCP clients and the OAuth resource bound to an authorization code.
-- Hand-registered partners stay client_secret_basic. Dynamic registration inserts none.
-- Do not apply until Derek says so. Applied by hand.
-- Deploy this before the MCP registration route. Existing partner reads fall back if the
-- column is missing. Registration does not.

SET search_path TO public, pg_catalog, pg_temp;

ALTER TABLE public.partner_apps
  ADD COLUMN IF NOT EXISTS token_endpoint_auth_method TEXT NOT NULL DEFAULT 'client_secret_basic'
    CHECK (token_endpoint_auth_method IN ('client_secret_basic', 'none'));

COMMENT ON COLUMN public.partner_apps.token_endpoint_auth_method IS
  'client_secret_basic is a confidential partner. none is a public MCP client and cannot be granted write scopes. The secret hash on a public client is unused.';

ALTER TABLE public.partner_authorization_codes
  ADD COLUMN IF NOT EXISTS resource TEXT
    CHECK (resource IS NULL OR char_length(resource) <= 256);

COMMENT ON COLUMN public.partner_authorization_codes.resource IS
  'RFC 8707 resource. Null for hand-registered write partners.';

-- partner_apps and partner_authorization_codes are already service-role only.
-- Column grants record that anon and authenticated get nothing on the new columns.
REVOKE ALL (token_endpoint_auth_method) ON TABLE public.partner_apps FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE (token_endpoint_auth_method) ON TABLE public.partner_apps TO service_role;

REVOKE ALL (resource) ON TABLE public.partner_authorization_codes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE (resource) ON TABLE public.partner_authorization_codes TO service_role;
