-- E21-F06-S01: moving a card programme and its eligibility from the current system. The history is loaded as ordinary
-- eligibility feeds, first into rehearsal programmes in the issuer's sandbox, and the ledger's answers are compared
-- with the current system's for a sample of cardholders. Design: docs/adr/0028.

-- A rehearsal programme holds a trial load of another programme's history, and so accepts feeds headed with its code.
ALTER TABLE card.programmes ADD COLUMN rehearses_programme_id uuid NULL REFERENCES card.programmes (id);
CREATE INDEX programmes_rehearsing ON card.programmes (rehearses_programme_id) WHERE rehearses_programme_id IS NOT NULL;

CREATE TABLE card.migrations (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programme_id   uuid NOT NULL UNIQUE REFERENCES card.programmes (id),
  account_id     uuid NOT NULL REFERENCES platform.accounts (id),
  source_system  text NOT NULL CHECK (char_length(source_system) BETWEEN 2 AND 200),
  scope          text NOT NULL CHECK (char_length(scope) BETWEEN 10 AND 4000),
  declared_by    text NOT NULL,
  declared_at    timestamptz NOT NULL DEFAULT now(),
  -- Who agreed the scope in discovery, as recorded by a person; cleared if the scope changes.
  agreed_with    text NULL,
  agreed_note    text NULL,
  agreed_by      text NULL,
  agreed_at      timestamptz NULL,
  CHECK ((agreed_at IS NULL) = (agreed_with IS NULL) AND (agreed_at IS NULL) = (agreed_by IS NULL))
);

-- One comparison of the ledger with the current system's answers. Never changed afterwards.
CREATE TABLE card.migration_checks (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number                 bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  migration_id           uuid NOT NULL REFERENCES card.migrations (id),
  account_id             uuid NOT NULL REFERENCES platform.accounts (id),
  -- The programme whose ledger was compared: a rehearsal programme, or the programme itself at cut-over.
  programme_id           uuid NOT NULL REFERENCES card.programmes (id),
  programme_code         text NOT NULL,
  kind                   text NOT NULL CHECK (kind IN ('rehearsal', 'cutover')),
  last_applied_sequence  integer NOT NULL CHECK (last_applied_sequence >= 1),
  file_name              text NOT NULL,
  sha256                 text NOT NULL,
  sample_size            integer NOT NULL CHECK (sample_size >= 1),
  cardholders            integer NOT NULL CHECK (cardholders >= 1),
  matched                integer NOT NULL CHECK (matched >= 0),
  mismatched             integer NOT NULL CHECK (mismatched >= 0),
  mismatches             jsonb NOT NULL,
  run_by                 text NOT NULL,
  run_at                 timestamptz NOT NULL DEFAULT now(),
  CHECK (matched + mismatched = sample_size)
);
CREATE INDEX migration_checks_by_migration ON card.migration_checks (migration_id, number);
CREATE TRIGGER migration_checks_immutable BEFORE UPDATE OR DELETE ON card.migration_checks
  FOR EACH ROW EXECUTE FUNCTION audit.prevent_change();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['migrations', 'migration_checks'] LOOP
    EXECUTE format('ALTER TABLE card.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE card.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON card.%I FOR ALL USING (platform.account_visible(account_id)) '
                   'WITH CHECK (platform.account_visible(account_id))', t || '_tenant', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE ON card.migrations TO astra_app;
GRANT SELECT, INSERT ON card.migration_checks TO astra_app;
