-- Personal steps of Onboarding (#39). Each partner records when they
-- finished (or skipped) their personal steps; null while not yet. The
-- invited partner is sent to them until then.

ALTER TABLE members ADD COLUMN personal_onboarded_at timestamptz;

-- Partners of a workspace that was set up already are planning: don't send
-- them through it.
UPDATE members m SET personal_onboarded_at = now()
  FROM workspaces w
 WHERE w.id = m.workspace_id AND w.onboarded_at IS NOT NULL AND m.role = 'partner';
