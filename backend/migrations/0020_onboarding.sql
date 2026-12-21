-- Onboarding (#37). The workspace records when its Onboarding was finished
-- or skipped; null while it is still to do. Who goes through it (the
-- workspace's earliest-joined partner) is worked out, not stored.

ALTER TABLE workspaces
  ADD COLUMN onboarded_at timestamptz,
  ADD COLUMN onboarding_skipped boolean NOT NULL DEFAULT false;

-- A workspace that already has functions was set up before Onboarding
-- existed: don't send its couple through it.
UPDATE workspaces w SET onboarded_at = now()
 WHERE EXISTS (SELECT 1 FROM functions f WHERE f.workspace_id = w.id);
