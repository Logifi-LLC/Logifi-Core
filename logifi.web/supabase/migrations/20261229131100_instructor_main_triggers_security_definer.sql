-- Main-CFI triggers ran as the caller. RLS hid other CFI rows, so every
-- accepting instructor became main, and promoting the next CFI on revoke
-- failed the student's WITH CHECK. Run as definer; CFIs cannot set kind.

CREATE OR REPLACE FUNCTION instructor_relationship_assign_main()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, pg_temp
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.relationship_kind IS DISTINCT FROM OLD.relationship_kind
     AND NEW.instructor_id IS NOT DISTINCT FROM auth.uid()
     AND auth.uid() IS DISTINCT FROM NEW.student_id
     AND NOT (COALESCE(OLD.status, '') = 'PENDING' AND NEW.status = 'ACTIVE')
     AND NEW.status IS DISTINCT FROM 'REVOKED' THEN
    RAISE EXCEPTION 'instructors cannot change relationship_kind';
  END IF;

  IF NEW.status = 'ACTIVE' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'ACTIVE') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM instructor_student_relationships r
      WHERE r.student_id = NEW.student_id
        AND r.status = 'ACTIVE'
        AND r.relationship_kind = 'main'
        AND r.id IS DISTINCT FROM NEW.id
    ) THEN
      NEW.relationship_kind := 'main';
    ELSE
      NEW.relationship_kind := 'linked';
    END IF;
  END IF;

  IF NEW.status = 'REVOKED' AND COALESCE(OLD.relationship_kind, '') = 'main' THEN
    NEW.relationship_kind := 'linked';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_instructor_relationship_assign_main ON instructor_student_relationships;
CREATE TRIGGER trg_instructor_relationship_assign_main
  BEFORE INSERT OR UPDATE OF status, relationship_kind
  ON instructor_student_relationships
  FOR EACH ROW
  EXECUTE FUNCTION instructor_relationship_assign_main();

CREATE OR REPLACE FUNCTION instructor_relationship_promote_main_after_revoke()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, pg_temp
AS $$
DECLARE
  v_next UUID;
BEGIN
  IF NEW.status = 'REVOKED' AND OLD.status = 'ACTIVE' AND OLD.relationship_kind = 'main' THEN
    SELECT r.id INTO v_next
    FROM instructor_student_relationships r
    WHERE r.student_id = NEW.student_id
      AND r.status = 'ACTIVE'
    ORDER BY r.created_at ASC
    LIMIT 1;

    IF v_next IS NOT NULL THEN
      UPDATE instructor_student_relationships
      SET relationship_kind = 'main'
      WHERE id = v_next;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_instructor_relationship_promote_main_after_revoke ON instructor_student_relationships;
CREATE TRIGGER trg_instructor_relationship_promote_main_after_revoke
  AFTER UPDATE OF status
  ON instructor_student_relationships
  FOR EACH ROW
  EXECUTE FUNCTION instructor_relationship_promote_main_after_revoke();

REVOKE ALL ON FUNCTION instructor_relationship_assign_main() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION instructor_relationship_promote_main_after_revoke() FROM PUBLIC, anon, authenticated;

-- Instructors cannot set relationship_kind; students use set_main_instructor.
-- PENDING→ACTIVE may land on main or linked via assign_main. Revoke may demote.
DROP POLICY IF EXISTS "Participants can update relationships"
  ON public.instructor_student_relationships;
CREATE POLICY "Participants can update relationships"
  ON public.instructor_student_relationships FOR UPDATE
  USING (
    (
      (select auth.uid()) = instructor_id
      AND status = 'PENDING'
    )
    OR (
      ((select auth.uid()) = student_id OR (select auth.uid()) = instructor_id)
      AND status IN ('PENDING', 'ACTIVE')
    )
  )
  WITH CHECK (
    (
      (select auth.uid()) = instructor_id
      AND status = 'ACTIVE'
      AND (
        (select auth.uid()) = student_id
        OR relationship_kind IN ('main', 'linked')
      )
    )
    OR (
      ((select auth.uid()) = student_id OR (select auth.uid()) = instructor_id)
      AND status = 'REVOKED'
    )
  );
