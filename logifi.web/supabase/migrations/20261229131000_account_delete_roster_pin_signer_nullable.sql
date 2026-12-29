-- Account deletion SET NULL on flight_signatures.signer_id was blocked by
-- flight_signatures_sign_method_fields_check, which required signer_id for
-- roster_pin. Identity remains NOT NULL via flight_signatures_signer_identity_check.

ALTER TABLE flight_signatures
  DROP CONSTRAINT IF EXISTS flight_signatures_sign_method_fields_check;

ALTER TABLE flight_signatures
  ADD CONSTRAINT flight_signatures_sign_method_fields_check
  CHECK (
    (sign_method = 'roster_pin')
    OR (
      sign_method = 'guest_drawn'
      AND guest_name IS NOT NULL
      AND length(trim(guest_name)) > 0
      AND drawn_signature_url IS NOT NULL
      AND length(trim(drawn_signature_url)) > 0
    )
  );
