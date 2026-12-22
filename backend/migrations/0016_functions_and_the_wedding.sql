-- Functions and The wedding (#33). A wedding is a set of functions, one of
-- them marked as The wedding; the workspace's church, reception venue and
-- wedding date-time move onto functions. weddingDateTime is now derived from
-- The wedding's date and time (membership.workspace).

ALTER TABLE functions ALTER COLUMN date DROP NOT NULL;  -- null: not fixed yet
ALTER TABLE functions ADD COLUMN is_wedding boolean NOT NULL DEFAULT false;
-- The mark lives on the function, not the workspace, so the two tables don't
-- point at each other (backups load tables in foreign-key order).
CREATE UNIQUE INDEX functions_one_wedding ON functions (workspace_id) WHERE is_wedding;

-- Move what the workspace held onto functions. A value the old API stored as
-- '' counts as unset.
UPDATE workspaces SET church = nullif(btrim(church), ''), reception_venue = nullif(btrim(reception_venue), '');

-- 1. The wedding: of the functions that aren't a reception, the one on the old
-- wedding date (IST) with a wedding-like name, else any with such a name, else
-- any on that date.
WITH old AS (
  SELECT id, (wedding_date_time AT TIME ZONE 'Asia/Kolkata')::date AS day
    FROM workspaces WHERE wedding_date_time IS NOT NULL OR church IS NOT NULL
), candidate AS (
  SELECT o.id AS workspace_id, f.id AS function_id, f.date, f.time,
         coalesce(f.date = o.day, false) AS on_the_day,
         f.name ~* '(wedding|matrimony|marriage|nikah|nikkah|vivah|kalyanam|minnu|thali|wedlock)' AS named
    FROM old o JOIN functions f ON f.workspace_id = o.id
   WHERE f.name !~* 'reception'
), pick AS (
  SELECT DISTINCT ON (workspace_id) workspace_id, function_id
    FROM candidate WHERE on_the_day OR named
   ORDER BY workspace_id, (on_the_day AND named) DESC, named DESC, date NULLS LAST, time NULLS LAST, function_id
)
UPDATE functions f SET is_wedding = true FROM pick WHERE f.id = pick.function_id;

-- 2. Workspaces with a wedding date or church but no such function get one.
INSERT INTO functions (id, workspace_id, name, is_wedding)
SELECT gen_random_uuid()::text, w.id, 'Wedding', true
  FROM workspaces w
 WHERE (w.wedding_date_time IS NOT NULL OR w.church IS NOT NULL)
   AND NOT EXISTS (SELECT 1 FROM functions f WHERE f.workspace_id = w.id AND f.is_wedding);

-- 3. The wedding keeps the countdown's date and time, and takes the church as
-- its venue. A venue it already has stays, and the church goes in its notes.
UPDATE functions f SET
  date  = coalesce((w.wedding_date_time AT TIME ZONE 'Asia/Kolkata')::date, f.date),
  time  = coalesce(to_char(w.wedding_date_time AT TIME ZONE 'Asia/Kolkata', 'HH24:MI'), f.time),
  venue = CASE WHEN nullif(btrim(f.venue), '') IS NULL THEN coalesce(w.church, f.venue) ELSE f.venue END,
  notes = CASE WHEN nullif(btrim(f.venue), '') IS NOT NULL AND w.church IS NOT NULL AND f.venue <> w.church
               THEN concat_ws(E'\n', nullif(f.notes, ''), 'Church: ' || w.church) ELSE f.notes END,
  updated_at = now()
  FROM workspaces w
 WHERE f.workspace_id = w.id AND f.is_wedding;

-- 4. The reception venue goes to the first function named like a reception,
-- made (on the wedding's date) if there's none.
INSERT INTO functions (id, workspace_id, name, date)
SELECT gen_random_uuid()::text, w.id, 'Reception', (w.wedding_date_time AT TIME ZONE 'Asia/Kolkata')::date
  FROM workspaces w
 WHERE w.reception_venue IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM functions f WHERE f.workspace_id = w.id AND NOT f.is_wedding AND f.name ~* 'reception');

WITH pick AS (
  SELECT DISTINCT ON (f.workspace_id) f.id, w.reception_venue
    FROM functions f JOIN workspaces w ON w.id = f.workspace_id
   WHERE w.reception_venue IS NOT NULL AND NOT f.is_wedding AND f.name ~* 'reception'
   ORDER BY f.workspace_id, f.date NULLS LAST, f.time NULLS LAST, f.id
)
UPDATE functions f SET
  venue = CASE WHEN nullif(btrim(f.venue), '') IS NULL THEN pick.reception_venue ELSE f.venue END,
  notes = CASE WHEN nullif(btrim(f.venue), '') IS NOT NULL AND f.venue <> pick.reception_venue
               THEN concat_ws(E'\n', nullif(f.notes, ''), 'Reception venue: ' || pick.reception_venue) ELSE f.notes END,
  updated_at = now()
  FROM pick
 WHERE f.id = pick.id;

ALTER TABLE workspaces
  DROP COLUMN wedding_date_time,
  DROP COLUMN church,
  DROP COLUMN reception_venue;
