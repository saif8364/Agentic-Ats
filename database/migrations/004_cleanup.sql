-- Preserve the original run identifier on completed human decisions.
ALTER TABLE approvals
  ADD COLUMN deleted_run_id uuid,
  ALTER COLUMN run_id DROP NOT NULL,
  ADD CONSTRAINT approval_run_origin CHECK (
    (run_id IS NOT NULL AND deleted_run_id IS NULL) OR
    (run_id IS NULL AND deleted_run_id IS NOT NULL AND status <> 'pending')
  );
