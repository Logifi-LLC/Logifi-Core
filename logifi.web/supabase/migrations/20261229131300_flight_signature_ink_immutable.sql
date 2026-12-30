-- Owners could UPDATE/DELETE objects in flight-signatures and replace ink
-- on a signed flight. Uploads stay allowed; service_role still bypasses RLS.

DROP POLICY IF EXISTS "Users can update own flight signatures" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own flight signatures" ON storage.objects;
