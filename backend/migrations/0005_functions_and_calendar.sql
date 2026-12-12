-- Wedding functions, their run-sheets, and calendar appointments (#9).
-- Shapes follow docs/data-model.md; who sees what is docs/access.md.

CREATE TABLE functions (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  name          text NOT NULL,
  subtitle      text,
  date          date NOT NULL,
  time          text CHECK (time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  time_note     text,
  venue         text,
  notes         text,
  color         text CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  dress_code    text,
  swatches      text[] NOT NULL DEFAULT '{}' CHECK (cardinality(swatches) <= 3),
  guest_event   boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX functions_workspace_date ON functions (workspace_id, date);

CREATE TABLE run_sheet_items (
  id               text PRIMARY KEY,
  function_id      text NOT NULL REFERENCES functions (id) ON DELETE CASCADE,
  time             text CHECK (time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  segment          text NOT NULL,
  note             text,
  owner_member_id  text REFERENCES members (id) ON DELETE SET NULL,
  owner_label      text,
  status           text NOT NULL DEFAULT 'draft' CHECK (status IN ('confirmed', 'draft', 'pending')),
  position         integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX run_sheet_items_function ON run_sheet_items (function_id, time, position);
CREATE INDEX run_sheet_items_owner ON run_sheet_items (owner_member_id);

CREATE TABLE calendar_events (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  title         text NOT NULL,
  date          date NOT NULL,
  time          text CHECK (time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  time_note     text,
  place         text,
  -- Member ids. Removing a member takes them out (calendar.forget_member).
  who           text[] NOT NULL DEFAULT '{}',
  function_id   text REFERENCES functions (id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX calendar_events_workspace_date ON calendar_events (workspace_id, date);

-- 0004 left tasks.function_id without a foreign key until functions existed.
-- No function existed before this migration, so any link is an orphan.
UPDATE tasks SET function_id = NULL WHERE function_id IS NOT NULL;
ALTER TABLE tasks
  ADD CONSTRAINT tasks_function_id_fkey FOREIGN KEY (function_id) REFERENCES functions (id) ON DELETE SET NULL;

-- Coordinator scopes named functions before functions existed; drop those
-- names, since none can match a function yet.
UPDATE members SET scope_function_ids = '{}' WHERE scope_function_ids <> '{}';
UPDATE invites SET scope_function_ids = '{}' WHERE scope_function_ids <> '{}';
