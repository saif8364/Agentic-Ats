CREATE TABLE workspaces (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL);
CREATE TABLE users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id),
 email text UNIQUE NOT NULL CHECK (email = lower(email)), password_hash text NOT NULL,
 role text NOT NULL CHECK (role IN ('administrator','recruiter','reviewer')),
 active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 csrf_hash text NOT NULL, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id),
 created_by uuid NOT NULL REFERENCES users(id), title text NOT NULL, description text NOT NULL,
 requirements jsonb NOT NULL DEFAULT '{}', weights jsonb NOT NULL,
 reviewed boolean NOT NULL DEFAULT false, archived boolean NOT NULL DEFAULT false,
 version integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (id, workspace_id)
);
CREATE TABLE candidates (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id),
 label text NOT NULL, deleted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(id,workspace_id)
);
CREATE TABLE resumes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id),
 candidate_id uuid NOT NULL, content_hash text NOT NULL, file_path text, format text NOT NULL CHECK(format IN ('pdf','docx')),
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','processing','ready','failed','deleted')),
 document jsonb, error_code text, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(candidate_id,workspace_id) REFERENCES candidates(id,workspace_id), UNIQUE(workspace_id,content_hash), UNIQUE(id,workspace_id)
);
CREATE TABLE workflow_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id), job_id uuid NOT NULL,
 created_by uuid NOT NULL REFERENCES users(id), status text NOT NULL DEFAULT 'queued', stage text NOT NULL DEFAULT 'queued',
 job_snapshot jsonb NOT NULL, results jsonb, error_code text, attempts integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(job_id,workspace_id) REFERENCES jobs(id,workspace_id), UNIQUE(id,workspace_id)
);
CREATE TABLE tasks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id),
 kind text NOT NULL CHECK(kind IN ('ingest','index','run','erase')), entity_id uuid NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','running','done','failed')),
 attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(), locked_at timestamptz,
 error_code text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX task_claim_idx ON tasks(status,available_at);
CREATE TABLE index_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id),
 collection_name text UNIQUE NOT NULL, model_id text NOT NULL, dimensions integer NOT NULL,
 active boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX one_active_index ON index_versions(workspace_id) WHERE active;
CREATE TABLE vector_refs (
 id text PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id), resume_id uuid NOT NULL,
 index_id uuid NOT NULL REFERENCES index_versions(id), chunk_id text NOT NULL,
 FOREIGN KEY(resume_id,workspace_id) REFERENCES resumes(id,workspace_id) ON DELETE CASCADE
);
CREATE TABLE agent_traces (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id),
 run_id uuid NOT NULL, agent text NOT NULL, tool text, duration_ms double precision NOT NULL,
 status text NOT NULL, model_id text, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(run_id,workspace_id) REFERENCES workflow_runs(id,workspace_id) ON DELETE CASCADE
);
CREATE TABLE approvals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id),
 run_id uuid NOT NULL, candidate_id uuid NOT NULL, action text NOT NULL CHECK(action IN ('shortlist','reject','offer')),
 proposed_by uuid NOT NULL REFERENCES users(id), reviewed_by uuid REFERENCES users(id),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','declined')),
 reason text NOT NULL CHECK(length(trim(reason)) >= 5), review_reason text, ranking_version text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), reviewed_at timestamptz,
 FOREIGN KEY(run_id,workspace_id) REFERENCES workflow_runs(id,workspace_id),
 FOREIGN KEY(candidate_id,workspace_id) REFERENCES candidates(id,workspace_id),
 CHECK ((status='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR
 (status IN ('approved','declined') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND length(trim(review_reason)) >= 5))
);
CREATE TABLE audit_logs (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id),
 actor_id uuid REFERENCES users(id), action text NOT NULL, entity_id uuid, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_workspace_idx ON audit_logs(workspace_id,id DESC);
CREATE INDEX jobs_workspace_idx ON jobs(workspace_id,created_at DESC);
CREATE INDEX candidates_workspace_idx ON candidates(workspace_id) WHERE deleted_at IS NULL;
CREATE INDEX resumes_workspace_idx ON resumes(workspace_id,status);
CREATE INDEX runs_workspace_idx ON workflow_runs(workspace_id,created_at DESC);
CREATE TABLE retention_policies (workspace_id uuid PRIMARY KEY REFERENCES workspaces(id), days integer NOT NULL DEFAULT 365 CHECK(days BETWEEN 1 AND 3650));
