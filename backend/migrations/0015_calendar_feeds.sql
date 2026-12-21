-- Private calendar feed links (#22): one per member at most, for Google and
-- Apple Calendar to subscribe to (GET /calendar/feed/{token}.ics). Only a
-- hash of the token is kept, so the URL is shown once, when it's made.
-- Removing a member deletes their link with them.
CREATE TABLE calendar_feeds (
    member_id       text PRIMARY KEY REFERENCES members (id) ON DELETE CASCADE,
    token_hash      text NOT NULL UNIQUE,  -- SHA-256 of the token in the URL
    created_at      timestamptz NOT NULL DEFAULT now(),
    last_fetched_at timestamptz  -- to within an hour, so polling isn't a write each time
);
