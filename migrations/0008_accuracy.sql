-- 1 when the product's probes agree with its official state, 0 when they don't, and empty when the two can't be compared.
ALTER TABLE probes ADD COLUMN agrees INTEGER;

-- The probes of the day that could be compared with the official state, and how many of them agreed.
ALTER TABLE probe_days ADD COLUMN compared INTEGER NOT NULL DEFAULT 0;
ALTER TABLE probe_days ADD COLUMN agreed INTEGER NOT NULL DEFAULT 0;

-- Each stretch in which the probes of a product disagreed with its official state.
CREATE TABLE disagreements (
  reference TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  PRIMARY KEY (reference, started_at)
) STRICT, WITHOUT ROWID;

CREATE UNIQUE INDEX one_open_disagreement ON disagreements (reference) WHERE ended_at IS NULL;
