-- Plat self-serve portal: invoices, messages, work queue (no schema change to 20270101120000).

SET search_path TO public, pg_catalog, pg_temp;

ALTER TABLE public.plat_requests
  ADD COLUMN IF NOT EXISTS signup_notified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS page_estimate_prompt_dismissed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS submitted_page_count INTEGER
    CHECK (submitted_page_count IS NULL OR submitted_page_count > 0),
  ADD COLUMN IF NOT EXISTS stripe_invoice_id TEXT,
  ADD COLUMN IF NOT EXISTS stripe_invoice_status TEXT,
  ADD COLUMN IF NOT EXISTS stripe_hosted_invoice_url TEXT,
  ADD COLUMN IF NOT EXISTS invoice_amount_cents INTEGER
    CHECK (invoice_amount_cents IS NULL OR invoice_amount_cents > 0),
  ADD COLUMN IF NOT EXISTS invoice_memo TEXT,
  ADD COLUMN IF NOT EXISTS invoice_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS work_started_at TIMESTAMPTZ;

COMMENT ON COLUMN public.plat_requests.signup_notified_at IS
  'When ops was emailed for this pilot''s first Plat sign-up.';
COMMENT ON COLUMN public.plat_requests.page_estimate_prompt_dismissed_at IS
  'Pilot dismissed the optional page estimate prompt in the portal.';
COMMENT ON COLUMN public.plat_requests.work_started_at IS
  'When Derek started digitization; counts toward max_open_jobs.';

CREATE TABLE IF NOT EXISTS public.plat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plat_request_id UUID NOT NULL REFERENCES public.plat_requests(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(body) > 0 AND char_length(body) <= 4000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_plat_messages_request_created
  ON public.plat_messages (plat_request_id, created_at ASC);

COMMENT ON TABLE public.plat_messages IS
  'Per-job pilot and admin messages. Writes use service role via API.';

ALTER TABLE public.plat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS plat_messages_select_own_or_admin ON public.plat_messages;
CREATE POLICY plat_messages_select_own_or_admin
  ON public.plat_messages FOR SELECT
  TO authenticated
  USING (
    public.is_logifi_admin()
    OR EXISTS (
      SELECT 1 FROM public.plat_requests pr
      WHERE pr.id = plat_request_id AND pr.user_id = (SELECT auth.uid())
    )
  );

REVOKE ALL ON TABLE public.plat_messages FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.plat_messages TO authenticated;
GRANT ALL ON TABLE public.plat_messages TO service_role;