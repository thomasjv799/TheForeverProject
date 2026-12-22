-- The Slack check-in for the Forever Challenge (#64). Partners only, and
-- direct messages only: channel_id is the person's own conversation with the bot.

-- Whose Slack account is whose: one per member, one member per account.
CREATE TABLE slack_links (
    member_id     text PRIMARY KEY REFERENCES members (id) ON DELETE CASCADE,
    team_id       text NOT NULL,
    slack_user_id text NOT NULL,
    channel_id    text NOT NULL,
    ask_hour      integer NOT NULL DEFAULT 21 CHECK (ask_hour BETWEEN 0 AND 23),  -- in India
    last_asked_on date,  -- the challenge day last asked about, so nobody is asked twice
    linked_at     timestamptz NOT NULL DEFAULT now(),
    UNIQUE (team_id, slack_user_id)
);

-- "link CODE": one live code per member, used once, good for 15 minutes.
CREATE TABLE slack_link_codes (
    member_id  text PRIMARY KEY REFERENCES members (id) ON DELETE CASCADE,
    code_hash  text NOT NULL UNIQUE,  -- SHA-256 of the code
    expires_at timestamptz NOT NULL
);

-- Slack sends an event again when it isn't sure we got it: each id is handled
-- once. Ids older than two days are deleted as new ones arrive.
CREATE TABLE slack_events (
    event_id    text PRIMARY KEY,
    received_at timestamptz NOT NULL DEFAULT now()
);
