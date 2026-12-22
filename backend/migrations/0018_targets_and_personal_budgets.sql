-- Targets and personal budgets (#35). The combined Target is the
-- workspace's, a personal Target its partner's; both are read only through
-- GET /budget. A budget line a partner owns is their personal budget, still
-- on the sheet and in every total. Shapes follow docs/data-model.md.

ALTER TABLE workspaces ADD COLUMN target bigint CHECK (target >= 0);
ALTER TABLE members ADD COLUMN target bigint CHECK (target >= 0);
ALTER TABLE budget_categories ADD COLUMN owner_id text REFERENCES members (id) ON DELETE SET NULL;
CREATE INDEX budget_categories_owner ON budget_categories (owner_id) WHERE owner_id IS NOT NULL;
