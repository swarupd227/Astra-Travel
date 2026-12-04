-- Synthetic content is labelled where it is stored, so that it can be told apart from filed content by the
-- system and not only by its wording, and replaced when real content arrives (ADR 0029).
ALTER TABLE refdata.versions ADD COLUMN synthetic boolean NOT NULL DEFAULT false;
ALTER TABLE compliance.filings ADD COLUMN synthetic boolean NOT NULL DEFAULT false;
ALTER TABLE studio.form_editions ADD COLUMN synthetic boolean NOT NULL DEFAULT false;
ALTER TABLE rating.manuals ADD COLUMN synthetic boolean NOT NULL DEFAULT false;
ALTER TABLE underwriting.sanctions_lists ADD COLUMN synthetic boolean NOT NULL DEFAULT false;

-- Content loaded before the label existed said so only in words. Those rows are marked from the words, with
-- the guards on approved records set aside for this one correction.
ALTER TABLE refdata.versions DISABLE TRIGGER USER;
UPDATE refdata.versions SET synthetic = true WHERE source ILIKE 'SYNTHETIC%';
ALTER TABLE refdata.versions ENABLE TRIGGER USER;

ALTER TABLE studio.form_editions DISABLE TRIGGER USER;
UPDATE studio.form_editions SET synthetic = true WHERE title ILIKE '%(synthetic%';
ALTER TABLE studio.form_editions ENABLE TRIGGER USER;

ALTER TABLE rating.manuals DISABLE TRIGGER USER;
UPDATE rating.manuals SET synthetic = true WHERE source ILIKE 'SYNTHETIC%';
ALTER TABLE rating.manuals ENABLE TRIGGER USER;

ALTER TABLE underwriting.sanctions_lists DISABLE TRIGGER USER;
UPDATE underwriting.sanctions_lists SET synthetic = true WHERE source ILIKE 'SYNTHETIC%';
ALTER TABLE underwriting.sanctions_lists ENABLE TRIGGER USER;

ALTER TABLE compliance.filings DISABLE TRIGGER USER;
UPDATE compliance.filings f SET synthetic = true
 WHERE f.created_by LIKE 'sample-%'
    OR EXISTS (SELECT 1 FROM studio.form_editions e WHERE e.id = f.item_id AND e.synthetic)
    OR EXISTS (SELECT 1 FROM rating.manuals m WHERE f.item_type = 'rate_manual' AND m.code = f.item_reference AND m.synthetic);
ALTER TABLE compliance.filings ENABLE TRIGGER USER;

-- A filing of a synthetic item is itself synthetic: nobody has to remember to say so.
CREATE FUNCTION compliance.filings_inherit_synthetic() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM studio.form_editions e WHERE e.id = NEW.item_id AND e.synthetic)
     OR EXISTS (SELECT 1 FROM rating.manuals m
                 WHERE NEW.item_type = 'rate_manual' AND m.code = NEW.item_reference AND m.synthetic) THEN
    NEW.synthetic := true;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER filings_inherit_synthetic BEFORE INSERT ON compliance.filings
  FOR EACH ROW EXECUTE FUNCTION compliance.filings_inherit_synthetic();

-- What a price or document of a plan version rests on that is synthetic, in words a person reads.
-- With no manuals named, the manuals published for the state on the date are the ones looked at.
CREATE FUNCTION rating.synthetic_inputs(p_plan_version uuid, p_manuals uuid[], p_state text, p_date date)
RETURNS text[] LANGUAGE sql STABLE AS $$
  WITH forms AS (
    SELECT e.id, e.synthetic
      FROM plans.plan_versions v
      JOIN plans.plans p ON p.id = v.plan_id
      JOIN studio.benefit_catalogues c ON c.id = v.catalogue_id
      JOIN studio.form_editions e ON e.id IN (c.schedule_edition_id, c.policy_edition_id, p.policy_edition_id)
     WHERE v.id = p_plan_version
  ), priced AS (
    SELECT m.code, m.synthetic
      FROM rating.manuals m
     WHERE CASE WHEN p_manuals IS NULL
                THEN m.state = p_state AND m.status = 'published' AND m.effective_from <= p_date
                     AND (m.effective_to IS NULL OR m.effective_to > p_date)
                ELSE m.id = ANY (p_manuals) END
  ), tables AS (
    SELECT dataset, synthetic FROM refdata.versions
     WHERE status = 'approved' AND effective_from <= p_date AND (effective_to IS NULL OR effective_to > p_date)
  )
  SELECT array_remove(ARRAY[
    CASE WHEN EXISTS (SELECT 1 FROM forms WHERE synthetic) THEN 'policy forms' END,
    CASE WHEN EXISTS (SELECT 1 FROM priced WHERE synthetic) THEN 'rates' END,
    CASE WHEN EXISTS (
      SELECT 1 FROM compliance.filings f
       WHERE f.synthetic AND f.state = p_state AND f.status = 'approved'
         AND (f.item_id IN (SELECT id FROM forms) OR f.item_reference IN (SELECT code FROM priced))
    ) THEN 'state filings' END,
    CASE WHEN EXISTS (SELECT 1 FROM tables WHERE synthetic AND dataset = 'premium_tax_rates') THEN 'premium tax rates' END,
    CASE WHEN EXISTS (SELECT 1 FROM tables WHERE synthetic AND dataset = 'state_disclosures') THEN 'state disclosure' END,
    CASE WHEN EXISTS (SELECT 1 FROM underwriting.sanctions_lists WHERE synthetic AND status = 'approved')
         THEN 'sanctions list' END
  ], NULL)
$$;
