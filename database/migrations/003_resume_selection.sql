ALTER TABLE resumes ADD COLUMN original_name text;
ALTER TABLE workflow_runs ADD COLUMN resume_ids uuid[];
