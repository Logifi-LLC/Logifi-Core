-- SkyWest Online session: connected flag only. No passwords or employee IDs.
CREATE TABLE skywest_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_ok_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id)
);

CREATE INDEX idx_skywest_integrations_user_id ON skywest_integrations(user_id);

ALTER TABLE skywest_integrations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own skywest integration"
  ON skywest_integrations FOR SELECT
  USING ((select auth.uid()) = user_id);

CREATE POLICY "Users can insert own skywest integration"
  ON skywest_integrations FOR INSERT
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Users can update own skywest integration"
  ON skywest_integrations FOR UPDATE
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Users can delete own skywest integration"
  ON skywest_integrations FOR DELETE
  USING ((select auth.uid()) = user_id);

REVOKE ALL ON TABLE skywest_integrations FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE skywest_integrations TO authenticated;

CREATE TRIGGER update_skywest_integrations_updated_at
  BEFORE UPDATE ON skywest_integrations
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

COMMENT ON TABLE skywest_integrations IS
  'SkyWest Autofi link status only. SWOL credentials and cookies stay on device; never stored here.';
