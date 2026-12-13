-- Guest logistics (#12): hotels and rooms, pickups, reception seating and
-- day-of check-in. docs/data-model.md, "Guests and logistics".

CREATE TABLE hotels (
    id           text PRIMARY KEY,
    workspace_id text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    name         text NOT NULL,
    total_rooms  integer NOT NULL DEFAULT 0 CHECK (total_rooms >= 0),
    rooms        text[] NOT NULL DEFAULT '{}',
    distance     text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hotels_workspace ON hotels (workspace_id);

-- A row means the guest needs a room; the hotel and room may come later.
CREATE TABLE accommodations (
    guest_id  text PRIMARY KEY REFERENCES guests (id) ON DELETE CASCADE,
    hotel_id  text REFERENCES hotels (id) ON DELETE SET NULL,
    room      text,
    check_in  date,
    check_out date,
    CHECK (check_out IS NULL OR check_in IS NULL OR check_out >= check_in)
);
CREATE INDEX accommodations_hotel ON accommodations (hotel_id);

-- A row means the guest needs a pickup.
CREATE TABLE pickups (
    guest_id text PRIMARY KEY REFERENCES guests (id) ON DELETE CASCADE,
    mode     text NOT NULL CHECK (mode IN ('train', 'flight', 'bus', 'car')),
    number   text,
    date     date,
    time     text CHECK (time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    at       text,
    car      text,
    driver   text,
    status   text NOT NULL DEFAULT 'unassigned' CHECK (status IN ('unassigned', 'assigned', 'en route', 'done'))
);

CREATE TABLE seating_tables (
    id           text PRIMARY KEY,
    workspace_id text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    number       integer NOT NULL CHECK (number >= 1),
    label        text,
    capacity     integer NOT NULL CHECK (capacity >= 1),
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (workspace_id, number)
);

ALTER TABLE households ADD COLUMN table_id text REFERENCES seating_tables (id) ON DELETE SET NULL;
CREATE INDEX households_table ON households (table_id);

CREATE TABLE checkins (
    function_id       text NOT NULL REFERENCES functions (id) ON DELETE CASCADE,
    household_id      text NOT NULL REFERENCES households (id) ON DELETE CASCADE,
    arrived           boolean NOT NULL,
    arrived_headcount integer CHECK (arrived_headcount >= 0),
    checked_in_by     text REFERENCES members (id) ON DELETE SET NULL,
    at                timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (function_id, household_id)
);
