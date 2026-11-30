CREATE TABLE ecb_archive_state (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  source_id TEXT NOT NULL CHECK (source_id = 'ecb-fx-reference'),
  source_format TEXT NOT NULL CHECK (source_format = 'ecb-exr-sdmx-csv'),
  latest_date TEXT,
  checked_at_ms INTEGER,
  admitted_attempt_id INTEGER NOT NULL DEFAULT 0,
  CHECK ((latest_date IS NULL) = (checked_at_ms IS NULL))
) STRICT;

INSERT INTO ecb_archive_state (singleton, source_id, source_format)
VALUES (1, 'ecb-fx-reference', 'ecb-exr-sdmx-csv');

CREATE TABLE ecb_fixing (
  observation_date TEXT PRIMARY KEY,
  admitted_attempt_id INTEGER NOT NULL CHECK (admitted_attempt_id > 0),
  usd_per_eur TEXT NOT NULL CHECK (CAST(usd_per_eur AS REAL) > 0),
  inr_per_eur TEXT NOT NULL CHECK (CAST(inr_per_eur AS REAL) > 0),
  usd_series TEXT NOT NULL DEFAULT 'EXR.D.USD.EUR.SP00.A'
    CHECK (usd_series = 'EXR.D.USD.EUR.SP00.A'),
  inr_series TEXT NOT NULL DEFAULT 'EXR.D.INR.EUR.SP00.A'
    CHECK (inr_series = 'EXR.D.INR.EUR.SP00.A')
) STRICT, WITHOUT ROWID;

CREATE TABLE ecb_source_health (
  attempt_id INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at_ms INTEGER NOT NULL,
  elapsed_ms INTEGER,
  outcome TEXT NOT NULL CHECK (outcome IN (
    'pending', 'admitted', 'superseded', 'timeout', 'upstream', 'oversized',
    'invalid', 'partial', 'late', 'storage'
  )),
  observation_date TEXT
) STRICT;

CREATE INDEX ecb_source_health_started ON ecb_source_health (started_at_ms);
