-- Offline issue/request: persist client created_at so later sign_endorsement
-- does not reject device signed_at as earlier than server created_at.

SET search_path = public, extensions, pg_catalog, pg_temp;

DROP FUNCTION IF EXISTS request_endorsement(UUID, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, TIMESTAMPTZ, UUID);
DROP FUNCTION IF EXISTS issue_endorsement(UUID, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, TIMESTAMPTZ, UUID);

CREATE OR REPLACE FUNCTION request_endorsement(
  p_instructor_id UUID,
  p_template_code TEXT,
  p_title TEXT,
  p_regulation_refs TEXT,
  p_body_template TEXT,
  p_field_values JSONB,
  p_rendered_body TEXT,
  p_expires_at TIMESTAMPTZ DEFAULT NULL,
  p_id UUID DEFAULT NULL,
  p_created_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_id UUID;
  v_existing endorsements%ROWTYPE;
  v_created_at TIMESTAMPTZ := NOW();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'not authorized';
  END IF;
  IF p_instructor_id IS NULL THEN
    RAISE EXCEPTION 'instructor id is required';
  END IF;
  IF trim(COALESCE(p_template_code, '')) = '' OR trim(COALESCE(p_title, '')) = '' THEN
    RAISE EXCEPTION 'template code and title are required';
  END IF;
  IF trim(COALESCE(p_rendered_body, '')) = '' THEN
    RAISE EXCEPTION 'rendered body is required';
  END IF;
  IF NOT endorsement_active_relationship(v_caller, p_instructor_id) THEN
    RAISE EXCEPTION 'no active instructor relationship';
  END IF;

  IF p_created_at IS NOT NULL
     AND p_created_at >= NOW() - interval '24 hours'
     AND p_created_at <= NOW() + interval '5 minutes' THEN
    v_created_at := p_created_at;
  END IF;

  IF p_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM endorsements WHERE id = p_id;
    IF FOUND THEN
      IF v_existing.student_id <> v_caller OR v_existing.instructor_id <> p_instructor_id THEN
        RAISE EXCEPTION 'endorsement id conflict';
      END IF;
      RETURN p_id;
    END IF;
    v_id := p_id;
  ELSE
    v_id := gen_random_uuid();
  END IF;

  INSERT INTO endorsements (
    id,
    student_id,
    instructor_id,
    template_code,
    regulation_refs,
    title,
    body_template,
    field_values,
    rendered_body,
    status,
    expires_at,
    created_at,
    updated_at
  )
  VALUES (
    v_id,
    v_caller,
    p_instructor_id,
    trim(p_template_code),
    COALESCE(p_regulation_refs, ''),
    trim(p_title),
    COALESCE(p_body_template, ''),
    COALESCE(p_field_values, '{}'::jsonb),
    trim(p_rendered_body),
    'pending',
    p_expires_at,
    v_created_at,
    v_created_at
  );

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION request_endorsement(UUID, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, TIMESTAMPTZ, UUID, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION request_endorsement(UUID, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, TIMESTAMPTZ, UUID, TIMESTAMPTZ) TO authenticated;

CREATE OR REPLACE FUNCTION issue_endorsement(
  p_student_id UUID,
  p_template_code TEXT,
  p_title TEXT,
  p_regulation_refs TEXT,
  p_body_template TEXT,
  p_field_values JSONB,
  p_rendered_body TEXT,
  p_expires_at TIMESTAMPTZ DEFAULT NULL,
  p_id UUID DEFAULT NULL,
  p_created_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_role TEXT;
  v_id UUID;
  v_existing endorsements%ROWTYPE;
  v_created_at TIMESTAMPTZ := NOW();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  SELECT up.role INTO v_role
  FROM user_profiles up
  WHERE up.id = v_caller;

  IF v_role IS NULL OR v_role NOT IN ('INSTRUCTOR', 'DUAL') THEN
    RAISE EXCEPTION 'only instructors can issue endorsements';
  END IF;

  IF p_student_id IS NULL THEN
    RAISE EXCEPTION 'student id is required';
  END IF;
  IF trim(COALESCE(p_template_code, '')) = '' OR trim(COALESCE(p_title, '')) = '' THEN
    RAISE EXCEPTION 'template code and title are required';
  END IF;
  IF trim(COALESCE(p_rendered_body, '')) = '' THEN
    RAISE EXCEPTION 'rendered body is required';
  END IF;
  IF NOT endorsement_active_relationship(p_student_id, v_caller) THEN
    RAISE EXCEPTION 'no active instructor relationship';
  END IF;

  IF p_created_at IS NOT NULL
     AND p_created_at >= NOW() - interval '24 hours'
     AND p_created_at <= NOW() + interval '5 minutes' THEN
    v_created_at := p_created_at;
  END IF;

  IF p_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM endorsements WHERE id = p_id;
    IF FOUND THEN
      IF v_existing.instructor_id <> v_caller OR v_existing.student_id <> p_student_id THEN
        RAISE EXCEPTION 'endorsement id conflict';
      END IF;
      RETURN p_id;
    END IF;
    v_id := p_id;
  ELSE
    v_id := gen_random_uuid();
  END IF;

  INSERT INTO endorsements (
    id,
    student_id,
    instructor_id,
    template_code,
    regulation_refs,
    title,
    body_template,
    field_values,
    rendered_body,
    status,
    expires_at,
    created_at,
    updated_at
  )
  VALUES (
    v_id,
    p_student_id,
    v_caller,
    trim(p_template_code),
    COALESCE(p_regulation_refs, ''),
    trim(p_title),
    COALESCE(p_body_template, ''),
    COALESCE(p_field_values, '{}'::jsonb),
    trim(p_rendered_body),
    'draft',
    p_expires_at,
    v_created_at,
    v_created_at
  );

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION issue_endorsement(UUID, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, TIMESTAMPTZ, UUID, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION issue_endorsement(UUID, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, TIMESTAMPTZ, UUID, TIMESTAMPTZ) TO authenticated;
