-- Where a goal's current value was when it was set (#52), so progress towards a
-- weight can run down as well as up. Existing goals keep null: nobody recorded
-- where they started, and guessing would show progress that isn't real.
ALTER TABLE goals ADD COLUMN start_value double precision;
