-- Decisions (#64): a question the Partners weigh, its options in order, the one
-- they chose, who decided, when and why, and the item it is about.
-- docs/data-model.md, "Decisions".

CREATE TABLE decisions (
    id                 text PRIMARY KEY,
    workspace_id       text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    question           text NOT NULL,
    -- One of its decision_options; null while open. No foreign key: the options
    -- point here, and the backup can't load tables that point at each other
    -- (backup.py, _load_order). decisions.py keeps it true.
    chosen_option_id   text,
    date               date,
    reason             text NOT NULL DEFAULT '',
    -- The linked item, at most one; deleting the item unlinks it.
    vendor_id          text REFERENCES vendors (id) ON DELETE SET NULL,
    function_id        text REFERENCES functions (id) ON DELETE SET NULL,
    task_id            text REFERENCES tasks (id) ON DELETE SET NULL,
    budget_category_id text REFERENCES budget_categories (id) ON DELETE SET NULL,
    -- The couple's record outlives whoever logged it.
    created_by         text REFERENCES members (id) ON DELETE SET NULL,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    CHECK ((chosen_option_id IS NULL) = (date IS NULL)),
    CHECK (num_nonnulls(vendor_id, function_id, task_id, budget_category_id) <= 1)
);
CREATE INDEX decisions_workspace ON decisions (workspace_id, date);

CREATE TABLE decision_options (
    id          text PRIMARY KEY,
    decision_id text NOT NULL REFERENCES decisions (id) ON DELETE CASCADE,
    position    integer NOT NULL,
    label       text NOT NULL
);
CREATE INDEX decision_options_decision ON decision_options (decision_id, position);

CREATE TABLE decision_deciders (
    decision_id text NOT NULL REFERENCES decisions (id) ON DELETE CASCADE,
    member_id   text NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    PRIMARY KEY (decision_id, member_id)
);
