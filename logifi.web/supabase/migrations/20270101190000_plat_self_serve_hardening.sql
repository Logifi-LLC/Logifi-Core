-- Plat self-serve hardening: grants, indexes, invoice/email claims, atomic start-work.
-- Apply after 20270101180000. Do not edit 20270101120000 (already live).

SET search_path TO public, pg_catalog, pg_temp;

ALTER TABLE public.plat_requests
  ADD COLUMN IF NOT EXISTS submit_notified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS invoice_claimed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS invoice_attempt INTEGER NOT NULL DEFAULT 0
    CHECK (invoice_attempt >= 0),
  ADD COLUMN IF NOT EXISTS slot_notified_at TIMESTAMPTZ;

COMMENT ON COLUMN public.plat_requests.submit_notified_at IS
  'When ops was emailed that this job finished uploading.';
COMMENT ON COLUMN public.plat_requests.invoice_claimed_at IS
  'Set while an invoice send is in flight so a double click cannot create two invoices.';
COMMENT ON COLUMN public.plat_requests.slot_notified_at IS
  'When ops was emailed that this paid job is next after a work slot opened.';

-- Existing live rows were emailed by the previous create-time notify.
UPDATE public.plat_requests
SET signup_notified_at = created_at
WHERE signup_notified_at IS NULL;

-- Admin-created upload sessions need a request row so messages and invoices can attach.
INSERT INTO public.plat_requests (user_id, status, approved_at, upload_session_id)
SELECT s.user_id, 'approved', NOW(), s.id
FROM public.plat_upload_sessions s
WHERE s.status = 'active'
  AND NOT EXISTS (
    SELECT 1 FROM public.plat_requests r WHERE r.upload_session_id = s.id
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.plat_requests r
    WHERE r.user_id = s.user_id AND r.status IN ('pending', 'approved')
  );

CREATE UNIQUE INDEX IF NOT EXISTS idx_plat_requests_stripe_invoice_id
  ON public.plat_requests (stripe_invoice_id)
  WHERE stripe_invoice_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_plat_requests_upload_session
  ON public.plat_requests (upload_session_id);

CREATE INDEX IF NOT EXISTS idx_plat_messages_author
  ON public.plat_messages (author_user_id, created_at DESC);

REVOKE ALL ON TABLE public.plat_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.plat_requests TO authenticated;
GRANT ALL ON TABLE public.plat_requests TO service_role;

REVOKE ALL ON TABLE public.plat_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.plat_settings TO authenticated;
GRANT ALL ON TABLE public.plat_settings TO service_role;

REVOKE ALL ON TABLE public.plat_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.plat_messages TO authenticated;
GRANT ALL ON TABLE public.plat_messages TO service_role;

CREATE OR REPLACE FUNCTION public.start_plat_work(p_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, pg_temp
AS $$
DECLARE
  v_req public.plat_requests%ROWTYPE;
  v_max integer;
  v_count integer;
BEGIN
  PERFORM pg_advisory_xact_lock(87231401);

  SELECT * INTO v_req
  FROM public.plat_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND OR v_req.status <> 'approved' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;

  IF v_req.paid_at IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unpaid');
  END IF;

  IF v_req.work_started_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'alreadyStarted', true);
  END IF;

  SELECT COALESCE(max_open_jobs, 3) INTO v_max
  FROM public.plat_settings
  WHERE id = 1;
  IF v_max IS NULL OR v_max < 1 THEN
    v_max := 3;
  END IF;

  SELECT count(*)::integer INTO v_count
  FROM public.plat_requests r
  JOIN public.plat_upload_sessions s ON s.id = r.upload_session_id
  WHERE r.status = 'approved'
    AND r.work_started_at IS NOT NULL
    AND s.status <> 'closed'
    AND NOT (
      s.uploads_submitted_at IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.plat_pages p
        WHERE p.session_id = s.id AND p.status = 'imported'
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.plat_pages p
        WHERE p.session_id = s.id
          AND p.status IN ('uploaded', 'in_review', 'approved')
      )
    );

  IF v_count >= v_max THEN
    RETURN jsonb_build_object('ok', false, 'code', 'cap', 'maxOpenJobs', v_max);
  END IF;

  UPDATE public.plat_requests
  SET work_started_at = NOW(), updated_at = NOW()
  WHERE id = p_request_id;

  RETURN jsonb_build_object('ok', true, 'alreadyStarted', false);
END;
$$;

REVOKE ALL ON FUNCTION public.start_plat_work(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_plat_work(uuid) TO service_role;
