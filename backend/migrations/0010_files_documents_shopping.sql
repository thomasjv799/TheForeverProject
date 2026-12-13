-- Files (#14): what each uploaded file is and which item it belongs to; the
-- bytes live in object storage under the file's id. Then the documents vault
-- and shopping items, which take files. docs/data-model.md, "Files and
-- documents" and "Our space".

CREATE TABLE files (
    id           text PRIMARY KEY,
    workspace_id text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    uploaded_by  text NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    name         text NOT NULL,
    size         bigint NOT NULL CHECK (size >= 0),
    content_type text NOT NULL,
    -- Null until an item takes the file; then the item's kind and id. A file
    -- belongs to one item at most.
    owner_type   text CHECK (owner_type IN ('document', 'shopping_photo', 'shopping_receipt')),
    owner_id     text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    CHECK ((owner_type IS NULL) = (owner_id IS NULL))
);
CREATE INDEX files_workspace ON files (workspace_id, owner_type, created_at);

CREATE TABLE documents (
    id           text PRIMARY KEY,
    workspace_id text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    name         text NOT NULL,
    folder       text NOT NULL CHECK (folder IN ('Contracts', 'Receipts', 'IDs', 'Church', 'Registration', 'Other')),
    file_id      text NOT NULL UNIQUE REFERENCES files (id),
    owner_id     text NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    visibility   text NOT NULL CHECK (visibility IN ('shared', 'private')),
    added        date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Kolkata')::date,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX documents_workspace ON documents (workspace_id, folder);

CREATE TABLE shopping_items (
    id              text PRIMARY KEY,
    workspace_id    text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    title           text NOT NULL,
    list            text NOT NULL CHECK (list IN ('Outfits', 'Jewellery', 'Gifts', 'Church & ceremony', 'Return gifts')),
    for_member      text,
    function_id     text REFERENCES functions (id) ON DELETE SET NULL,
    price           bigint NOT NULL DEFAULT 0 CHECK (price >= 0),
    stage           text NOT NULL DEFAULT 'idea' CHECK (stage IN ('idea', 'ordered', 'trial', 'alteration', 'ready')),
    store           text,
    tint            text,
    photo_file_id   text UNIQUE REFERENCES files (id),
    receipt_file_id text UNIQUE REFERENCES files (id),
    receipt_amount  bigint CHECK (receipt_amount >= 0),
    hidden_from     text REFERENCES members (id) ON DELETE SET NULL,
    hidden_until    date,
    pickup_date     date,
    trial_date      date,
    rental_pickup   date,
    rental_return   date,
    rental_deposit  bigint CHECK (rental_deposit >= 0),
    created_by      text NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    CHECK ((rental_pickup IS NULL) = (rental_return IS NULL))
);
CREATE INDEX shopping_workspace ON shopping_items (workspace_id, stage);
