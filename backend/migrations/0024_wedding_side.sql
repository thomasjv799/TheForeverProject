-- Which side of the wedding a Partner is (#64), so the budget dashboard can
-- say "Bride's part" and "Groom's part". Null while not said, which is fine:
-- the app then goes by names. Two Partners may have the same one.

ALTER TABLE members ADD COLUMN wedding_side text CHECK (wedding_side IN ('bride', 'groom'));
