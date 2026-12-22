-- Email alerts (#64): one email a day to each member who asked, about dates
-- coming up. docs/data-model.md, "Email alerts". Days are how many before the
-- date (0 is the day itself), at most five; empty means none.

CREATE FUNCTION alert_days_ok(days integer[]) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$ SELECT cardinality(days) <= 5 AND 0 <= ALL (days) AND 90 >= ALL (days) $$;

CREATE TABLE alert_preferences (
    member_id           text PRIMARY KEY REFERENCES members (id) ON DELETE CASCADE,
    enabled             boolean NOT NULL DEFAULT false,
    task_days           integer[] NOT NULL CHECK (alert_days_ok(task_days)),
    vendor_payment_days integer[] NOT NULL CHECK (alert_days_ok(vendor_payment_days)),
    function_days       integer[] NOT NULL CHECK (alert_days_ok(function_days)),
    shopping_days       integer[] NOT NULL CHECK (alert_days_ok(shopping_days)),
    test_sent_at        timestamptz,  -- the last test email asked for, at most one a minute
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now()
);

-- Other days for one item. No foreign key on item_id (four tables): a row a
-- deleted item leaves behind matches nothing.
CREATE TABLE alert_items (
    member_id  text NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    kind       text NOT NULL CHECK (kind IN ('task', 'vendor_payment', 'function', 'shopping')),
    item_id    text NOT NULL,
    days       integer[] NOT NULL CHECK (alert_days_ok(days)),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (member_id, kind, item_id)
);

-- What has been emailed, so nothing is twice. `due` is in the key: a date
-- that moves alerts again. `lead` is the number of days it had reached.
CREATE TABLE alerts_sent (
    member_id  text NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    kind       text NOT NULL,
    item_id    text NOT NULL,
    date       text NOT NULL DEFAULT '',  -- which of a shopping item's dates, e.g. 'trial'
    due        date NOT NULL,
    lead       integer NOT NULL,
    sent_on    date NOT NULL,  -- the day in India
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (member_id, kind, item_id, date, due, lead)
);
