SET search_path = public;

CREATE POLICY digifi_correction_feedback_delete_own
  ON digifi_correction_feedback FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);