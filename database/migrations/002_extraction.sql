ALTER TABLE tasks DROP CONSTRAINT tasks_kind_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_kind_check CHECK(kind IN ('ingest','index','run','erase','extract_job'));
ALTER TABLE jobs ADD COLUMN extraction_status text NOT NULL DEFAULT 'not_requested';
ALTER TABLE jobs ADD COLUMN extraction_model text;
