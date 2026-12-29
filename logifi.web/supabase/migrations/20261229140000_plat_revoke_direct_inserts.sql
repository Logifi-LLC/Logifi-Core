-- Plat pages and documents are written through Nitro APIs with the service role.
-- Direct authenticated INSERT let a signed-in user point storage_bucket/storage_path
-- at another user's private object, then trigger service-role sign/remove.

SET search_path = public, pg_catalog, pg_temp;

DROP POLICY IF EXISTS plat_pages_insert_own_uploaded ON public.plat_pages;
REVOKE INSERT ON TABLE public.plat_pages FROM authenticated;
GRANT SELECT, UPDATE, DELETE ON TABLE public.plat_pages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.plat_pages TO service_role;

DROP POLICY IF EXISTS plat_documents_insert_own_session ON public.plat_documents;
REVOKE INSERT ON TABLE public.plat_documents FROM authenticated;
GRANT SELECT, DELETE ON TABLE public.plat_documents TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.plat_documents TO service_role;
