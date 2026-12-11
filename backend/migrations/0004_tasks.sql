-- Tasks in Our space (#8), with owners, subtasks and comments. Shapes follow
-- docs/data-model.md; who sees what is docs/access.md's Tasks row.

CREATE TABLE tasks (
  id               text PRIMARY KEY,
  workspace_id     text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  title            text NOT NULL,
  description      text,
  -- Functions arrive in #9, whose migration adds the foreign key.
  function_id      text,
  due              date,
  status           text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'done')),
  priority         text NOT NULL DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'low')),
  bucket_override  text CHECK (bucket_override IN ('6+ months', '3-6 months', '1-3 months', 'Final month', 'Wedding week')),
  module           text,
  visibility       text NOT NULL DEFAULT 'shared' CHECK (visibility IN ('shared', 'private')),
  -- A member id, kept as history with no foreign key: a shared task outlives
  -- its creator, and the contract always names one. A private task is its
  -- creator's alone and goes with them (tasks.forget_member).
  created_by       text NOT NULL,
  completed_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tasks_workspace_due ON tasks (workspace_id, due);
CREATE INDEX tasks_function ON tasks (workspace_id, function_id);

CREATE TABLE task_owners (
  task_id    text NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
  member_id  text NOT NULL REFERENCES members (id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, member_id)
);
CREATE INDEX task_owners_member ON task_owners (member_id);

CREATE TABLE subtasks (
  id          text PRIMARY KEY,
  task_id     text NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
  title       text NOT NULL,
  done        boolean NOT NULL DEFAULT false,
  position    integer NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX subtasks_task ON subtasks (task_id, position);

CREATE TABLE task_comments (
  id          text PRIMARY KEY,
  task_id     text NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
  -- A member id with no foreign key, like tasks.created_by: a comment stays,
  -- with its author, when the author is removed.
  author_id   text NOT NULL,
  text        text NOT NULL,
  mentions    text[] NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX task_comments_task ON task_comments (task_id, created_at);
