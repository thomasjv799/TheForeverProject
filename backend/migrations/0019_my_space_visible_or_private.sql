-- My space visibility (#36, ADR 0006): goals, habits and grooming items are
-- 'visible' (the other partner reads them, read-only) or 'private' (they only
-- count in the partner's status), replacing 'summary' / 'private'. New items
-- start visible. Every existing item becomes private, so nothing is shown
-- that its owner hasn't chosen to show. Items that were 'private' before now
-- count in the other partner's status.
ALTER TABLE goals DROP CONSTRAINT goals_visibility_check;
UPDATE goals SET visibility = 'private';
ALTER TABLE goals ADD CONSTRAINT goals_visibility_check CHECK (visibility IN ('visible', 'private'));
ALTER TABLE goals ALTER COLUMN visibility SET DEFAULT 'visible';

ALTER TABLE habits DROP CONSTRAINT habits_visibility_check;
UPDATE habits SET visibility = 'private';
ALTER TABLE habits ADD CONSTRAINT habits_visibility_check CHECK (visibility IN ('visible', 'private'));
ALTER TABLE habits ALTER COLUMN visibility SET DEFAULT 'visible';

ALTER TABLE grooming_items DROP CONSTRAINT grooming_items_visibility_check;
UPDATE grooming_items SET visibility = 'private';
ALTER TABLE grooming_items ADD CONSTRAINT grooming_items_visibility_check CHECK (visibility IN ('visible', 'private'));
ALTER TABLE grooming_items ALTER COLUMN visibility SET DEFAULT 'visible';
