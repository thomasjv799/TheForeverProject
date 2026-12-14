-- Our Journey and the honeymoon (#16): memories with a photo; one trip per
-- wedding, with research items and both partners' votes, itinerary days,
-- shared and personal packing lists, and travel documents that may hold a
-- file. docs/data-model.md, "Our Journey and honeymoon".

ALTER TABLE files DROP CONSTRAINT files_owner_type_check,
    ADD CONSTRAINT files_owner_type_check CHECK (owner_type IN (
        'document', 'shopping_photo', 'shopping_receipt', 'weekly_photo', 'memory', 'trip_document'));

CREATE TABLE memories (
    id            text PRIMARY KEY,
    workspace_id  text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    title         text NOT NULL,
    -- 2023, 2023-05 or 2023-05-14: sorts as text, oldest first.
    date          text NOT NULL CHECK (date ~ '^\d{4}(-\d{2}(-\d{2})?)?$'),
    place         text NOT NULL DEFAULT '',
    story         text NOT NULL DEFAULT '',
    tint          text,
    photo_file_id text UNIQUE REFERENCES files (id),
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX memories_workspace ON memories (workspace_id, date);

CREATE TABLE trips (
    workspace_id text PRIMARY KEY REFERENCES workspaces (id) ON DELETE CASCADE,
    destination  text NOT NULL DEFAULT '',
    decided      boolean NOT NULL DEFAULT false,
    "from"       date,
    "to"         date,
    budget       bigint NOT NULL DEFAULT 0 CHECK (budget >= 0),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    CHECK ("from" IS NULL OR "to" IS NULL OR "to" >= "from")
);

CREATE TABLE research_items (
    id           text PRIMARY KEY,
    workspace_id text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    title        text NOT NULL,
    kind         text NOT NULL CHECK (kind IN ('destination', 'stay', 'activity', 'flight', 'other')),
    link         text,
    notes        text NOT NULL DEFAULT '',
    price        bigint CHECK (price >= 0),
    status       text NOT NULL DEFAULT 'idea' CHECK (status IN ('idea', 'shortlisted', 'booked', 'dropped')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX research_items_workspace ON research_items (workspace_id, created_at);

CREATE TABLE research_votes (
    research_item_id text NOT NULL REFERENCES research_items (id) ON DELETE CASCADE,
    member_id        text NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    vote             text NOT NULL CHECK (vote IN ('up', 'down')),
    PRIMARY KEY (research_item_id, member_id)
);

CREATE TABLE trip_days (
    id           text PRIMARY KEY,
    workspace_id text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    date         date NOT NULL,
    title        text NOT NULL,
    items        text[] NOT NULL DEFAULT '{}',
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trip_days_workspace ON trip_days (workspace_id, date);

CREATE TABLE packing_items (
    id           text PRIMARY KEY,
    workspace_id text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    item         text NOT NULL,
    -- Null: the shared list. Set: that partner's personal list, which the
    -- other partner sees only as packed/total.
    owner_id     text REFERENCES members (id) ON DELETE CASCADE,
    packed       boolean NOT NULL DEFAULT false,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX packing_items_workspace ON packing_items (workspace_id, owner_id);

CREATE TABLE trip_documents (
    id           text PRIMARY KEY,
    workspace_id text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    name         text NOT NULL,
    done         boolean NOT NULL DEFAULT false,
    file_id      text UNIQUE REFERENCES files (id),
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trip_documents_workspace ON trip_documents (workspace_id, created_at);
