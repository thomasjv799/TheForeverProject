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
    to_self             boolean NOT NULL DEFAULT true,  -- the address they sign in with; a Partner may leave it out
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

-- Who else a Partner's alerts go to. Nobody gets any before they confirm from
-- their own inbox, or after they unsubscribe.
CREATE TABLE alert_recipients (
    id                 text PRIMARY KEY,
    member_id          text NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    name               text NOT NULL,  -- for the greeting
    email              text NOT NULL CHECK (email = lower(email)),
    paused             boolean NOT NULL DEFAULT false,
    confirmed_at       timestamptz,
    unsubscribed_at    timestamptz,
    confirm_hash       text UNIQUE,  -- SHA-256 of the link's token; null once used
    confirm_expires_at timestamptz,
    confirm_sent_at    timestamptz,  -- when Resend took the latest confirmation email; null if it didn't
    -- As it is, not a hash: every alert carries this link, so it's written again each
    -- morning. All it can do is stop the emails.
    unsubscribe_token  text NOT NULL UNIQUE,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    UNIQUE (member_id, email)
);

-- Confirmation emails, for the limits on them. Not tied to the recipient, so removing
-- one and adding it again doesn't start afresh. After a day only those that went out
-- and weren't confirmed stay: an address gets only a few of them ever.
CREATE TABLE alert_confirmations (
    id           text PRIMARY KEY,
    workspace_id text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    member_id    text NOT NULL,
    address_hash text NOT NULL,  -- SHA-256 of the inbox: without a +tag, or the dots Gmail ignores
    failed       boolean NOT NULL DEFAULT false,
    confirmed    boolean NOT NULL DEFAULT false,  -- the address has confirmed since
    asked_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX alert_confirmations_workspace ON alert_confirmations (workspace_id, asked_at);

-- What has been emailed to whom, so nothing is twice. `due` is in the key: a date
-- that moves alerts again. `lead` is the number of days it had reached.
CREATE TABLE alerts_sent (
    member_id    text NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    recipient_id text REFERENCES alert_recipients (id) ON DELETE CASCADE,  -- null: the member's own address
    kind         text NOT NULL,
    item_id      text NOT NULL,
    date         text NOT NULL DEFAULT '',  -- which of a shopping item's dates, e.g. 'trial'
    due          date NOT NULL,
    lead         integer NOT NULL,
    sent_on      date NOT NULL,  -- the day in India
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX alerts_sent_own ON alerts_sent (member_id, kind, item_id, date, due, lead) WHERE recipient_id IS NULL;
CREATE UNIQUE INDEX alerts_sent_added ON alerts_sent (recipient_id, kind, item_id, date, due, lead) WHERE recipient_id IS NOT NULL;
