-- The rest of My space (#15): the Forever Challenge, grooming, habits and the
-- journal, each its owner's alone (docs/access.md, "The My space rule").
-- Statuses, streaks, grace and restarts are computed on read from the logs
-- (docs/data-model.md), so nothing here stores them.

CREATE TABLE challenges (
    id           text PRIMARY KEY,
    workspace_id text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    owner_id     text NOT NULL UNIQUE REFERENCES members (id) ON DELETE CASCADE,
    name         text NOT NULL DEFAULT 'Forever Challenge',
    start_date   date NOT NULL,
    length       integer NOT NULL DEFAULT 75 CHECK (length BETWEEN 7 AND 365),
    mode         text NOT NULL DEFAULT 'Flexible' CHECK (mode IN ('Flexible', 'Steady', 'Hard')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE challenge_rules (
    id           text PRIMARY KEY,
    challenge_id text NOT NULL REFERENCES challenges (id) ON DELETE CASCADE,
    label        text NOT NULL,
    detail       text,
    kind         text NOT NULL DEFAULT 'check' CHECK (kind IN ('check', 'water')),
    -- The walk, sleep by 11 pm and 2.5 L of water: seeded, never edited or removed.
    mandatory    boolean NOT NULL DEFAULT false,
    position     integer NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX challenge_rules_challenge ON challenge_rules (challenge_id, position);

CREATE TABLE day_logs (
    challenge_id text NOT NULL REFERENCES challenges (id) ON DELETE CASCADE,
    date         date NOT NULL,
    done         jsonb NOT NULL DEFAULT '{}',   -- check rule id -> done
    water_ml     integer NOT NULL DEFAULT 0 CHECK (water_ml >= 0),
    weight_kg    numeric(5, 1) CHECK (weight_kg > 0),
    note         text,
    PRIMARY KEY (challenge_id, date)
);

CREATE TABLE weekly_photos (
    challenge_id text NOT NULL REFERENCES challenges (id) ON DELETE CASCADE,
    week         integer NOT NULL CHECK (week >= 1),
    file_id      text NOT NULL UNIQUE REFERENCES files (id) ON DELETE CASCADE,
    PRIMARY KEY (challenge_id, week)
);

ALTER TABLE files DROP CONSTRAINT files_owner_type_check,
    ADD CONSTRAINT files_owner_type_check CHECK (owner_type IN ('document', 'shopping_photo', 'shopping_receipt', 'weekly_photo'));

CREATE TABLE grooming_items (
    id           text PRIMARY KEY,
    workspace_id text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    owner_id     text NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    kind         text NOT NULL CHECK (kind IN ('routine', 'appointment')),
    title        text NOT NULL,
    "when"       text,
    date         date,
    time         text,          -- HH:MM, as on functions and appointments
    place        text,
    done         boolean NOT NULL DEFAULT false,
    visibility   text NOT NULL DEFAULT 'summary' CHECK (visibility IN ('private', 'summary')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX grooming_owner ON grooming_items (owner_id);

CREATE TABLE habits (
    id           text PRIMARY KEY,
    workspace_id text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    owner_id     text NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    title        text NOT NULL,
    cadence      text NOT NULL CHECK (cadence IN ('daily', 'weekly', 'monthly')),
    start_date   date NOT NULL,
    visibility   text NOT NULL DEFAULT 'summary' CHECK (visibility IN ('private', 'summary')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX habits_owner ON habits (owner_id);

CREATE TABLE habit_logs (
    habit_id text NOT NULL REFERENCES habits (id) ON DELETE CASCADE,
    date     date NOT NULL,
    PRIMARY KEY (habit_id, date)   -- a row means done that day
);

CREATE TABLE journal_entries (
    id           text PRIMARY KEY,
    workspace_id text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    owner_id     text NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    date         date NOT NULL,
    text         text NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX journal_owner ON journal_entries (owner_id, date DESC);
