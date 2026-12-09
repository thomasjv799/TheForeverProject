-- Goals, the first private My space area (#7). See
-- docs/superpowers/specs/2026-12-09-partner-status-design.md.

CREATE TABLE goals (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  -- The member who created it. For a shared couple goal it is only history,
  -- and the goal outlives them.
  owner_id      text REFERENCES members (id) ON DELETE SET NULL,
  shared        boolean NOT NULL DEFAULT false,
  visibility    text NOT NULL DEFAULT 'summary' CHECK (visibility IN ('private', 'summary')),
  title         text NOT NULL,
  period        text NOT NULL CHECK (period IN ('date', 'week', 'month')),
  start_date    date,
  target_date   date,
  current       double precision NOT NULL DEFAULT 0,
  target        double precision,
  unit          text,
  milestones    jsonb NOT NULL DEFAULT '[]',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  -- A personal goal always has its owner. Removing a member deletes their own
  -- goals first (myspace.forget_member); if that were skipped, this check
  -- would make the removal fail rather than orphan the goal.
  CHECK (shared OR owner_id IS NOT NULL)
);
CREATE INDEX goals_owner ON goals (owner_id) WHERE NOT shared;
CREATE INDEX goals_shared ON goals (workspace_id) WHERE shared;
