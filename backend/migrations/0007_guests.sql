-- Guests and RSVPs (#11): households, guests (one invitation line each), RSVPs
-- per guest function, and CSV imports awaiting review. docs/data-model.md,
-- "Guests and logistics". Seating, rooms, pickups and check-in come with #12.

CREATE TABLE households (
    id           text PRIMARY KEY,
    workspace_id text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    name         text NOT NULL,
    side         text NOT NULL CHECK (side IN ('bride', 'groom', 'friends')),
    city         text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX households_workspace ON households (workspace_id, side);

CREATE TABLE guests (
    id           text PRIMARY KEY,
    household_id text NOT NULL REFERENCES households (id) ON DELETE CASCADE,
    name         text NOT NULL,
    headcount    integer NOT NULL DEFAULT 1 CHECK (headcount >= 1),
    relation     text,
    parish       text,
    city         text,
    phone        text,
    tags         text[] NOT NULL DEFAULT '{}',
    diet         text CHECK (diet IN ('Non-veg', 'Veg', 'Vegan', 'No beef', 'No pork')),
    allergies    text,
    notes        text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX guests_household ON guests (household_id);

-- A missing row means the guest isn't invited to that function. Only guest
-- functions take RSVPs; the API checks that, since it can change later.
CREATE TABLE rsvps (
    guest_id    text NOT NULL REFERENCES guests (id) ON DELETE CASCADE,
    function_id text NOT NULL REFERENCES functions (id) ON DELETE CASCADE,
    value       text NOT NULL CHECK (value IN ('yes', 'no', 'maybe', 'pending')),
    PRIMARY KEY (guest_id, function_id)
);
CREATE INDEX rsvps_function ON rsvps (function_id);

CREATE TABLE guest_imports (
    id           text PRIMARY KEY,
    workspace_id text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    created_by   text NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    rows         jsonb NOT NULL,
    errors       jsonb NOT NULL DEFAULT '[]',
    expires_at   timestamptz NOT NULL,
    committed_at timestamptz
);
