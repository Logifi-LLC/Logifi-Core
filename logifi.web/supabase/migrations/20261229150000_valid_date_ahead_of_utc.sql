-- Allow logbook dates up to one calendar day ahead of DB CURRENT_DATE so pilots
-- east of UTC can log "today" before UTC midnight (matches client validation).

ALTER TABLE public.log_entries
  DROP CONSTRAINT IF EXISTS valid_date;

ALTER TABLE public.log_entries
  ADD CONSTRAINT valid_date CHECK (date <= (CURRENT_DATE + 1));