-- Sources (#34): an editable list of where money comes from, replacing the
-- fixed contribution sources and the payments' free-text Source column.
-- docs/data-model.md (Budget) has the shapes.

CREATE TABLE sources (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  name          text NOT NULL CHECK (btrim(name) <> ''),
  -- The seeded family sources' link to a coordinator's side, kept through renames.
  side          text CHECK (side IN ('bride', 'groom')),
  position      integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, side)
);
CREATE UNIQUE INDEX sources_workspace_name ON sources (workspace_id, lower(name));
CREATE INDEX sources_workspace ON sources (workspace_id, position);

-- Every workspace gets the three sources sign-in now seeds (budget.seed_sources).
INSERT INTO sources (id, workspace_id, name, side, position)
SELECT w.id || ':source:' || t.position, w.id, t.name, t.side, t.position
  FROM workspaces w
 CROSS JOIN (VALUES ('Couple', NULL, 0), ('Bride''s family', 'bride', 1), ('Groom''s family', 'groom', 2))
       AS t (name, side, position);

-- Free-text payment sources that match no source by name (ignoring case and
-- surrounding spaces) become sources of their own, in order of first use.
INSERT INTO sources (id, workspace_id, name, position)
SELECT n.workspace_id || ':source:' || (2 + n.rank), n.workspace_id, n.name, 2 + n.rank
  FROM (
    SELECT f.workspace_id, f.name, row_number() OVER (PARTITION BY f.workspace_id ORDER BY f.first_used, f.name) AS rank
      FROM (
        SELECT c.workspace_id, (array_agg(btrim(p.source) ORDER BY p.created_at, p.id))[1] AS name,
               min(p.created_at) AS first_used
          FROM payments p
          JOIN budget_items i ON i.id = p.item_id
          JOIN budget_categories c ON c.id = i.category_id
         WHERE btrim(coalesce(p.source, '')) <> ''
         GROUP BY c.workspace_id, lower(btrim(p.source))
      ) f
     WHERE NOT EXISTS (SELECT 1 FROM sources s WHERE s.workspace_id = f.workspace_id AND lower(s.name) = lower(f.name))
  ) n;

-- A source in use can't be deleted (no cascade); the API says why first.
ALTER TABLE payments ADD COLUMN source_id text REFERENCES sources (id);
UPDATE payments p
   SET source_id = s.id
  FROM budget_items i, budget_categories c, sources s
 WHERE i.id = p.item_id AND c.id = i.category_id
   AND s.workspace_id = c.workspace_id AND lower(s.name) = lower(btrim(p.source));
ALTER TABLE payments DROP COLUMN source;
CREATE INDEX payments_source ON payments (source_id);

ALTER TABLE contributions ADD COLUMN source_id text REFERENCES sources (id);
UPDATE contributions k
   SET source_id = s.id
  FROM sources s
 WHERE s.workspace_id = k.workspace_id AND s.name = k.source;
ALTER TABLE contributions ALTER COLUMN source_id SET NOT NULL;
ALTER TABLE contributions DROP COLUMN source;
ALTER TABLE contributions ALTER COLUMN amount DROP NOT NULL;
CREATE INDEX contributions_source ON contributions (source_id);
