-- E14-F03-S05: delivery of loads to the data platform, recorded per destination so that a new destination (such as
-- the enterprise data platform replacing a development one) receives every load from the first. Design: docs/adr/0026.
CREATE TABLE integration.data_deliveries (
  load_id       uuid NOT NULL REFERENCES integration.data_loads (id),
  destination   text NOT NULL CHECK (char_length(destination) BETWEEN 1 AND 1000),
  status        text NOT NULL CHECK (status IN ('delivered', 'failed')),
  attempts      integer NOT NULL CHECK (attempts >= 1),
  delivered_at  timestamptz NULL,
  last_error    text NULL,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (load_id, destination),
  CHECK ((status = 'delivered') = (delivered_at IS NOT NULL))
);
CREATE INDEX data_deliveries_latest ON integration.data_deliveries (destination, delivered_at DESC);
GRANT SELECT, INSERT, UPDATE ON integration.data_deliveries TO astra_app;
