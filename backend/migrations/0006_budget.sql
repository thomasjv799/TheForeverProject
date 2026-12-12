-- The budget sheet on the Sheets template (#10). Shapes follow
-- docs/data-model.md (Budget); totals are computed, never stored.

CREATE TABLE budget_categories (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  name          text NOT NULL,
  budget        bigint NOT NULL DEFAULT 0 CHECK (budget >= 0),
  total         bigint CHECK (total >= 0),      -- typed on the line's Total row, kept as entered
  total_note    text,
  note          text,
  position      integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX budget_categories_workspace ON budget_categories (workspace_id, position);

CREATE TABLE budget_items (
  id           text PRIMARY KEY,
  category_id  text NOT NULL REFERENCES budget_categories (id) ON DELETE CASCADE,
  name         text NOT NULL,
  amount       bigint NOT NULL DEFAULT 0 CHECK (amount >= 0),
  total        bigint CHECK (total >= 0),
  position     integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX budget_items_category ON budget_items (category_id, position);

CREATE TABLE payments (
  id          text PRIMARY KEY,
  item_id     text NOT NULL REFERENCES budget_items (id) ON DELETE CASCADE,
  spent       bigint NOT NULL CHECK (spent >= 0),
  date        date,
  note        text,
  source      text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payments_item ON payments (item_id);

-- Template columns (amount, spent, total, note, source) and custom ones. A
-- removed template column's row is deleted; its values live on items and
-- payments, so putting it back by key restores them.
CREATE TABLE budget_columns (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  key           text NOT NULL,
  label         text NOT NULL,
  visible       boolean NOT NULL DEFAULT true,
  custom        boolean NOT NULL,
  position      integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, key),
  CHECK (custom OR key IN ('amount', 'spent', 'total', 'note', 'source'))
);

CREATE TABLE payment_custom_values (
  payment_id  text NOT NULL REFERENCES payments (id) ON DELETE CASCADE,
  column_id   text NOT NULL REFERENCES budget_columns (id) ON DELETE CASCADE,
  value       text NOT NULL,
  PRIMARY KEY (payment_id, column_id)
);

CREATE TABLE contributions (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  source        text NOT NULL CHECK (source IN ('Couple', 'Bride''s family', 'Groom''s family')),
  amount        bigint NOT NULL CHECK (amount >= 0),
  note          text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contributions_workspace ON contributions (workspace_id);

-- Workspaces made before this migration get the template columns that
-- sign-in now seeds (budget.seed_columns). Ids only need to be unique.
INSERT INTO budget_columns (id, workspace_id, key, label, custom, position)
SELECT w.id || ':' || t.key, w.id, t.key, t.label, false, t.position
  FROM workspaces w
 CROSS JOIN (VALUES ('amount', 'Amount', 0), ('spent', 'Amount spent', 1), ('total', 'Total', 2),
                    ('note', 'Notes', 3), ('source', 'Source', 4)) AS t (key, label, position);
